import { hostname } from "node:os";
import { CRM_REPLY_WINDOW_MS } from "@palaloe/contracts";
import { ulid } from "ulid";
import { isLive } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as Storage from "$pkg/storage";
import type { TClaimedRecipient } from "./broadcast.repository";
import * as BroadcastRepository from "./broadcast.repository";
import * as ConversationRepository from "./conversation.repository";
import { openStatusFor } from "./conversation.service";
import * as Realtime from "./realtime";
import * as TemplateRepository from "./template.repository";
import {
  INSTAGRAM_ATTACHMENT,
  inboxText,
  instagramText,
  isMediaHeader,
  sendComponents,
} from "./template-message";

/**
 * Sends queued campaigns, a batch at a time, from inside the API process.
 *
 * Only one process sends a given campaign: it holds the campaign's lease,
 * renewed as it goes, and claims each batch of recipients before sending, so
 * a second instance (or a restart mid-batch) never sends a row twice. A lease
 * or claim left behind by a crash expires and is taken over.
 */

const TICK_MS = 30_000;
const LEASE_TTL_MS = 5 * 60_000;
const CLAIM_TTL_MS = 30 * 60_000;
const BATCH_SIZE = 150;
/** Renew the lease and re-read the campaign's status this often. */
const CHECK_EVERY = 10;

/**
 * Pause between WhatsApp messages by the number's quality rating: a number
 * whose rating drops is sent to more slowly, and one rated RED is not sent
 * from at all until a person looks at it.
 */
const WHATSAPP_PACE_MS: Record<Meta.TWhatsappQualityRating, number> = {
  GREEN: 300,
  YELLOW: 1500,
  RED: 0,
  UNKNOWN: 1000,
};
const INSTAGRAM_PACE_MS = 1000;

/** Meta errors that stop the run instead of failing one recipient. */
const RATE_LIMITED = new Set([130429]);
/** …and these also pause the campaign: no later message would get through. */
const ACCOUNT_OR_TEMPLATE = new Set([190, 132001, 132015, 132016]);

const owner = `${hostname()}:${process.pid}:${ulid()}`;

let running: Promise<void> | null = null;
let stopping = false;
let timer: ReturnType<typeof setInterval> | null = null;

type TBroadcast = NonNullable<
  Awaited<ReturnType<typeof BroadcastRepository.findById>>
>;
type TTemplate = NonNullable<
  Awaited<ReturnType<typeof TemplateRepository.findById>>
>;
type TOutcome = "next" | "stop";

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function asValues(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string"
    )
  );
}

function metaDetail(error: unknown) {
  return error instanceof Meta.MetaApiError
    ? { status: error.status, code: error.code }
    : {};
}

/** Pauses a sending campaign; the reason goes to the log for whoever looks. */
async function pause(broadcastId: string, reason: string) {
  const paused = await BroadcastRepository.transition(
    broadcastId,
    ["QUEUED", "RUNNING"],
    { status: "PAUSED" }
  );
  if (paused) log.warn("Campaign paused", { broadcastId, reason });
}

async function fail(broadcastId: string, reason: string) {
  await BroadcastRepository.recount(broadcastId);
  await BroadcastRepository.transition(broadcastId, ["QUEUED", "RUNNING"], {
    status: "FAILED",
    completedAt: new Date(),
  });
  log.error("Campaign failed", { broadcastId, reason });
}

async function skip(
  recipient: TClaimedRecipient,
  broadcastId: string,
  reason: string
) {
  await BroadcastRepository.moveRecipient(
    { id: recipient.id, broadcastId },
    ["PENDING"],
    "SKIPPED",
    { errorMessage: reason }
  );
}

/**
 * The inbox copy of a sent campaign message, in the contact's conversation
 * (started here when there is none), so the reply that follows has context.
 * Best effort: a failure here never un-sends the message.
 */
async function recordInInbox(
  broadcast: TBroadcast,
  template: TTemplate,
  recipient: TClaimedRecipient,
  content: string,
  externalMessageId: string | null
) {
  try {
    const { contact } = recipient;
    const platform = broadcast.channel.type;
    const now = new Date();
    let conversation = await ConversationRepository.findByChannelAndContact(
      broadcast.channelId,
      contact.id
    );
    if (!conversation) {
      try {
        conversation = await ConversationRepository.create({
          platform,
          externalId:
            platform === "WHATSAPP"
              ? ((contact.waUserId ?? contact.noWhatsapp) as string)
              : (contact.instagramId as string),
          contactId: contact.id,
          channelId: broadcast.channelId,
          // A reply to the campaign goes to whoever answers new threads.
          status: await openStatusFor(broadcast.channelId),
          lastMessageAt: now,
          lastInboundAt: null,
        });
      } catch {
        // Started by an inbound message a moment ago.
        conversation = await ConversationRepository.findByChannelAndContact(
          broadcast.channelId,
          contact.id
        );
        if (!conversation) throw new Error("Conversation not created");
      }
    }

    const media = isMediaHeader(template.headerType) && template.headerMediaUrl;
    const message = await ConversationRepository.createMessage({
      conversationId: conversation.id,
      sender: "AGENT",
      senderUserId: broadcast.createdById,
      content,
      ...(media
        ? {
            mediaUrl: template.headerMediaUrl,
            mediaType: (template.headerType as string).toLowerCase(),
          }
        : {}),
      deliveryStatus: "SENT",
      externalMessageId,
      createdAt: now,
    });
    await ConversationRepository.update(conversation.id, {
      lastMessageAt: now,
    });
    Realtime.publish(platform, "message_sent", {
      conversationId: conversation.id,
      message,
    });
  } catch (error) {
    log.error("Campaign message not recorded in the inbox", {
      broadcastId: broadcast.id,
      error,
    });
  }
}

/** Meta fetches the header itself. */
const fetchable = (url: string | null) => (url ? Storage.linkFor(url) : null);

/** The outcome of one Meta call: its message ID, or what to do instead. */
async function attempt(
  broadcastId: string,
  recipient: TClaimedRecipient,
  send: () => Promise<string | null>
): Promise<{ id: string | null } | { outcome: TOutcome }> {
  try {
    return { id: await send() };
  } catch (error) {
    const code = error instanceof Meta.MetaApiError ? error.code : undefined;
    const status =
      error instanceof Meta.MetaApiError ? error.status : undefined;
    if (code !== undefined && RATE_LIMITED.has(code)) {
      await BroadcastRepository.unclaim([recipient.id]);
      log.warn("Campaign rate limited by Meta; retrying later", {
        broadcastId,
      });
      return { outcome: "stop" };
    }
    if (
      status === 401 ||
      (code !== undefined && ACCOUNT_OR_TEMPLATE.has(code))
    ) {
      await BroadcastRepository.unclaim([recipient.id]);
      await pause(
        broadcastId,
        error instanceof Error ? error.message : "Meta refused the account"
      );
      return { outcome: "stop" };
    }
    if (!(error instanceof Meta.MetaApiError)) {
      // Meta unreachable: try this one again on a later run.
      await BroadcastRepository.unclaim([recipient.id]);
      log.error("Campaign could not reach Meta", {
        broadcastId,
        error,
      });
      return { outcome: "stop" };
    }
    log.warn("Campaign message refused", {
      broadcastId,
      ...metaDetail(error),
    });
    await BroadcastRepository.moveRecipient(
      { id: recipient.id, broadcastId },
      ["PENDING"],
      "FAILED",
      { errorMessage: error.message.slice(0, 500) }
    );
    return { outcome: "next" };
  }
}

async function sendWhatsapp(
  broadcast: TBroadcast,
  template: TTemplate,
  recipient: TClaimedRecipient
): Promise<TOutcome> {
  const { contact } = recipient;
  if (!contact.noWhatsapp && !contact.waUserId) {
    await skip(recipient, broadcast.id, "The contact has no WhatsApp number");
    return "next";
  }
  const values = asValues(recipient.variables);
  const built = sendComponents(
    { ...template, headerMediaUrl: fetchable(template.headerMediaUrl) },
    values
  );
  if (built.missing !== null) {
    await skip(recipient, broadcast.id, `No value for {{${built.missing}}}`);
    return "next";
  }

  const result = await attempt(broadcast.id, recipient, () =>
    Meta.whatsappSendTemplate(
      broadcast.channel.externalChannelId,
      { phone: contact.noWhatsapp, userId: contact.waUserId },
      {
        name: template.name,
        language: template.language,
        components: built.components,
      }
    )
  );
  if ("outcome" in result) return result.outcome;

  await BroadcastRepository.moveRecipient(
    { id: recipient.id, broadcastId: broadcast.id },
    ["PENDING"],
    "SENT",
    { externalMessageId: result.id, sentAt: new Date(), errorMessage: null }
  );
  await recordInInbox(
    broadcast,
    template,
    recipient,
    inboxText(template, values, broadcast.name),
    result.id
  );
  return "next";
}

async function sendInstagram(
  broadcast: TBroadcast,
  template: TTemplate,
  recipient: TClaimedRecipient
): Promise<TOutcome> {
  const { contact } = recipient;
  const igsid = contact.instagramId;
  const conversation = igsid
    ? await ConversationRepository.findByChannelAndContact(
        broadcast.channelId,
        contact.id
      )
    : null;
  // Instagram only takes a business message within 24 hours of the last one
  // from the customer; the window may have closed since the campaign was made.
  const open =
    conversation?.lastInboundAt &&
    Date.now() - conversation.lastInboundAt.getTime() < CRM_REPLY_WINDOW_MS;
  if (!igsid || !open) {
    await skip(
      recipient,
      broadcast.id,
      "Outside Instagram's 24-hour messaging window"
    );
    return "next";
  }

  const values = asValues(recipient.variables);
  const kind =
    isMediaHeader(template.headerType) && template.headerMediaUrl
      ? INSTAGRAM_ATTACHMENT[
          template.headerType as keyof typeof INSTAGRAM_ATTACHMENT
        ]
      : null;
  if (kind) {
    const media = await attempt(broadcast.id, recipient, () =>
      Meta.instagramSendAttachment(
        broadcast.channel.externalChannelId,
        igsid,
        kind,
        Storage.linkFor(template.headerMediaUrl as string)
      )
    );
    if ("outcome" in media) return media.outcome;
  }
  const text = instagramText(template, values);
  const result = await attempt(broadcast.id, recipient, () =>
    Meta.instagramSendText(broadcast.channel.externalChannelId, igsid, text)
  );
  if ("outcome" in result) return result.outcome;

  await BroadcastRepository.moveRecipient(
    { id: recipient.id, broadcastId: broadcast.id },
    ["PENDING"],
    "SENT",
    { externalMessageId: result.id, sentAt: new Date(), errorMessage: null }
  );
  await recordInInbox(broadcast, template, recipient, text, result.id);
  return "next";
}

/** Marks a campaign done once nothing is left to send. */
async function finishIfDone(broadcastId: string) {
  if ((await BroadcastRepository.countPending(broadcastId)) > 0) return;
  await BroadcastRepository.recount(broadcastId);
  const done = await BroadcastRepository.transition(
    broadcastId,
    ["QUEUED", "RUNNING"],
    { status: "COMPLETED", completedAt: new Date() }
  );
  if (done) log.info("Campaign completed", { broadcastId });
}

/** Sends one campaign until it is done, paused, or this process stops. */
async function runBroadcast(broadcastId: string) {
  const staleLease = new Date(Date.now() - LEASE_TTL_MS);
  if (
    !(await BroadcastRepository.acquireLease(broadcastId, owner, staleLease))
  ) {
    return;
  }
  try {
    const broadcast = await BroadcastRepository.findById(broadcastId);
    if (!broadcast) return;
    await BroadcastRepository.transition(broadcastId, ["QUEUED"], {
      status: "RUNNING",
      ...(broadcast.startedAt ? {} : { startedAt: new Date() }),
    });

    const template = broadcast.templateId
      ? await TemplateRepository.findById(broadcast.templateId)
      : null;
    if (!template) return fail(broadcastId, "The template was deleted");

    if (
      broadcast.channel.type !== "WHATSAPP" &&
      broadcast.channel.type !== "INSTAGRAM"
    ) {
      return fail(
        broadcastId,
        "Campaigns only go out on WhatsApp or Instagram"
      );
    }
    const whatsapp = broadcast.channel.type === "WHATSAPP";
    if (whatsapp && template.status !== "APPROVED") {
      return pause(
        broadcastId,
        `The template is ${template.status.toLowerCase()} on Meta`
      );
    }
    if (!isLive(broadcast.channel)) {
      return pause(broadcastId, "The channel is not connected");
    }

    while (!stopping) {
      let pace = INSTAGRAM_PACE_MS;
      if (whatsapp) {
        const rating = await Meta.whatsappQualityRating(
          broadcast.channel.externalChannelId
        );
        if (rating === "RED") {
          return pause(
            broadcastId,
            "The WhatsApp number's quality rating is RED"
          );
        }
        pace = WHATSAPP_PACE_MS[rating];
      }

      const token = `${owner}:${ulid()}`;
      const batch = await BroadcastRepository.claimBatch(
        broadcastId,
        token,
        new Date(Date.now() - CLAIM_TTL_MS),
        BATCH_SIZE
      );
      if (batch.length === 0) return finishIfDone(broadcastId);

      for (let i = 0; i < batch.length; i++) {
        if (i % CHECK_EVERY === 0 || stopping) {
          const leased = await BroadcastRepository.renewLease(
            broadcastId,
            owner
          );
          const status = await BroadcastRepository.statusOf(broadcastId);
          if (stopping || !leased || status !== "RUNNING") {
            await BroadcastRepository.unclaim(batch.slice(i).map((r) => r.id));
            return;
          }
        }
        const outcome = whatsapp
          ? await sendWhatsapp(broadcast, template, batch[i])
          : await sendInstagram(broadcast, template, batch[i]);
        if (outcome === "stop") {
          await BroadcastRepository.unclaim(
            batch.slice(i + 1).map((r) => r.id)
          );
          return;
        }
        if (pace > 0) await sleep(pace);
      }
    }
  } finally {
    await BroadcastRepository.releaseLease(broadcastId, owner).catch(
      () => undefined
    );
  }
}

async function runDue() {
  try {
    for (const { id } of await BroadcastRepository.listDue(new Date())) {
      if (stopping) break;
      await runBroadcast(id);
    }
  } catch (error) {
    log.error("Campaign queue failed", { error });
  }
}

/** Runs the queue now unless it is already running. */
export function kick() {
  if (running || stopping) return;
  running = runDue().finally(() => {
    running = null;
  });
}

/** Template status every few minutes, the campaign queue every 30 seconds. */
export function scheduleCampaigns(syncTemplates: () => Promise<unknown>) {
  kick();
  timer = setInterval(kick, TICK_MS);
  timer.unref();

  const TEMPLATE_SYNC_MS = 5 * 60_000;
  setInterval(() => {
    if (!stopping) void syncTemplates().catch(() => undefined);
  }, TEMPLATE_SYNC_MS).unref();
}

/** Lets the current message finish, hands back the rest of the batch. */
export async function stopCampaigns() {
  stopping = true;
  if (timer) clearInterval(timer);
  await running;
}
