import { hostname } from "node:os";
import {
  CRM_PHONE_PACE,
  CRM_REPLY_WINDOW_MS,
  isReviewed,
  isViaPhone,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import { whyNoCampaign } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as Storage from "$pkg/storage";
import * as Web from "$pkg/whatsapp-web";
import type { TClaimedRecipient } from "./broadcast.repository";
import * as BroadcastRepository from "./broadcast.repository";
import * as ConversationRepository from "./conversation.repository";
import { openStatusFor } from "./conversation.service";
import * as Outbound from "./outbound";
import * as Realtime from "./realtime";
import * as TemplateRepository from "./template.repository";
import {
  INSTAGRAM_ATTACHMENT,
  inboxText,
  instagramText,
  isMediaHeader,
  missingValue,
  phoneInboxText,
  phoneText,
  sendComponents,
} from "./template-message";

/**
 * Sends queued campaigns, a batch at a time, from inside the API process.
 *
 * Only one process sends a given campaign: it holds the campaign's lease,
 * renewed as it goes, and claims each batch of recipients before sending, so
 * a second instance (or a restart mid-batch) never sends a row twice. A lease
 * or claim left behind by a crash expires and is taken over.
 *
 * An account sends its campaigns one after another, next to those of the others: a
 * number linked by its QR code takes hours over what Meta does in minutes.
 */

const TICK_MS = 30_000;
const LEASE_TTL_MS = 5 * 60_000;
const CLAIM_TTL_MS = 30 * 60_000;
const BATCH_SIZE = 150;
/** Renew the lease and re-read the campaign's status this often. */
const CHECK_EVERY = 10;
/** A linked number is slow: few at a time, and it looks before each of them. */
const PHONE_BATCH_SIZE = 10;
/** So many in a row that did not go out from a linked number say something is wrong. */
const MOST_FAILURES = 5;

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
/** A test does not wait for it. */
export const phonePace = { scale: 1_000 };

/** Meta errors that stop the run instead of failing one recipient. */
const RATE_LIMITED = new Set([130429]);
/** …and these also pause the campaign: no later message would get through. */
const ACCOUNT_OR_TEMPLATE = new Set([190, 132001, 132015, 132016]);

const owner = `${hostname()}:${process.pid}:${ulid()}`;

/** What each account is sending, by its channel. */
const lanes = new Map<string, Promise<void>>();
let looking: Promise<void> | null = null;
let stopping = false;
let timer: ReturnType<typeof setInterval> | null = null;

type TBroadcast = NonNullable<
  Awaited<ReturnType<typeof BroadcastRepository.findById>>
>;
type TTemplate = NonNullable<
  Awaited<ReturnType<typeof TemplateRepository.findById>>
>;
/** How long to wait before the next one, or that there is none for now. */
type TOutcome = number | "stop";

const asleep = new Set<() => void>();
const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    const wake = () => {
      clearTimeout(alarm);
      asleep.delete(wake);
      resolve();
    };
    const alarm = setTimeout(wake, ms);
    asleep.add(wake);
  });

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

/** Pauses a sending campaign, and keeps why for whoever opens it. */
async function pause(broadcastId: string, reason: string) {
  const paused = await BroadcastRepository.transition(
    broadcastId,
    ["QUEUED", "RUNNING"],
    { status: "PAUSED", problem: reason.slice(0, 500) }
  );
  if (paused) log.warn("Campaign paused", { broadcastId, reason });
}

async function fail(broadcastId: string, reason: string) {
  await BroadcastRepository.recount(broadcastId);
  await BroadcastRepository.transition(broadcastId, ["QUEUED", "RUNNING"], {
    status: "FAILED",
    problem: reason,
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
  /** Their address on the channel. */
  address: string,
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
          externalId: address,
          contactId: contact.id,
          channelId: broadcast.channelId,
          // A reply to the campaign goes to whoever answers new threads.
          status: await openStatusFor(broadcast.channelId, contact.id),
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

/** Sent: what it is called from now on, and its copy in the inbox. */
async function succeed(
  broadcast: TBroadcast,
  template: TTemplate,
  recipient: TClaimedRecipient,
  sent: { address: string; content: string; id: string | null }
) {
  await BroadcastRepository.moveRecipient(
    { id: recipient.id, broadcastId: broadcast.id },
    ["PENDING"],
    "SENT",
    { externalMessageId: sent.id, sentAt: new Date(), errorMessage: null }
  );
  await recordInInbox(
    broadcast,
    template,
    recipient,
    sent.address,
    sent.content,
    sent.id
  );
}

const refuse = (
  broadcastId: string,
  recipient: TClaimedRecipient,
  reason: string
) =>
  BroadcastRepository.moveRecipient(
    { id: recipient.id, broadcastId },
    ["PENDING"],
    "FAILED",
    { errorMessage: reason.slice(0, 500) }
  );

/** The outcome of one Meta call: its message ID, or whether others follow. */
async function attempt(
  broadcastId: string,
  recipient: TClaimedRecipient,
  send: () => Promise<string | null>
): Promise<{ id: string | null } | { outcome: "next" | "stop" }> {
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
    await refuse(broadcastId, recipient, error.message);
    return { outcome: "next" };
  }
}

/**
 * What to make of a message a linked number did not send. Whatever is wrong with the
 * number or the file is no fault of this recipient, who is still to go.
 */
async function phoneFailure(
  broadcastId: string,
  recipient: TClaimedRecipient,
  error: unknown
): Promise<"next" | "stop"> {
  const known = error instanceof Web.WhatsappWebError ? error : null;
  log.warn("Campaign message not sent", {
    broadcastId,
    ...Outbound.failureFields(error),
  });
  // A file that cannot be read, or a video without ffmpeg: so it is for everyone.
  const isOurs = known?.status === 422 && !known.code;
  if (known && (known.code === Web.NO_NEW_CHATS || isOurs)) {
    await BroadcastRepository.unclaim([recipient.id]);
    await pause(broadcastId, known.message);
    return "stop";
  }
  // Starting, or without its connection for a moment: again on a later run.
  if (!known || [404, 409, 503].includes(known.status)) {
    await BroadcastRepository.unclaim([recipient.id]);
    return "stop";
  }
  // One that timed out may have arrived: nobody gets it twice.
  await refuse(broadcastId, recipient, known.message);
  return "next";
}

/** A number linked by its QR code sends it as a message of its own. */
async function sendFromPhone(
  broadcast: TBroadcast,
  template: TTemplate,
  recipient: TClaimedRecipient,
  run: { failures: number }
): Promise<TOutcome> {
  const { contact } = recipient;
  const chat = await ConversationRepository.findByChannelAndContact(
    broadcast.channelId,
    contact.id
  );
  const address =
    chat?.externalId ??
    (contact.noWhatsapp && Web.addressOf(contact.noWhatsapp));
  if (!address) {
    await skip(recipient, broadcast.id, "The contact has no WhatsApp number");
    return 0;
  }
  const values = asValues(recipient.variables);
  const missing = missingValue(template, values);
  if (missing !== null) {
    await skip(recipient, broadcast.id, `No value for {{${missing}}}`);
    return 0;
  }

  const pace =
    phonePace.scale *
    CRM_PHONE_PACE[chat?.lastInboundAt ? "known" : "stranger"];
  const text = phoneText(template, values);
  let id: string | null;
  try {
    id = await Outbound.sendWritten(broadcast.channel, address, template, text);
  } catch (error) {
    const next = await phoneFailure(broadcast.id, recipient, error);
    if (next === "stop") return next;
    const isGone =
      error instanceof Web.WhatsappWebError && error.code === Web.NOT_THERE;
    // A number nobody has is no sign of trouble with ours.
    if (!isGone && ++run.failures >= MOST_FAILURES) {
      await pause(
        broadcast.id,
        "Several messages in a row did not go out. See why below."
      );
      return "stop";
    }
    return pace;
  }
  run.failures = 0;
  await succeed(broadcast, template, recipient, {
    address,
    content: phoneInboxText(template, text, broadcast.name),
    id,
  });
  return pace;
}

async function sendWhatsapp(
  broadcast: TBroadcast,
  template: TTemplate,
  recipient: TClaimedRecipient,
  pace: number
): Promise<TOutcome> {
  const { contact } = recipient;
  const address = contact.waUserId ?? contact.noWhatsapp;
  if (!address) {
    await skip(recipient, broadcast.id, "The contact has no WhatsApp number");
    return 0;
  }
  const values = asValues(recipient.variables);
  const built = sendComponents(
    { ...template, headerMediaUrl: fetchable(template.headerMediaUrl) },
    values
  );
  if (built.missing !== null) {
    await skip(recipient, broadcast.id, `No value for {{${built.missing}}}`);
    return 0;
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
  if ("outcome" in result) return result.outcome === "stop" ? "stop" : pace;
  await succeed(broadcast, template, recipient, {
    address,
    content: inboxText(template, values, broadcast.name),
    id: result.id,
  });
  return pace;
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
    return 0;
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
    if ("outcome" in media) {
      return media.outcome === "stop" ? "stop" : INSTAGRAM_PACE_MS;
    }
  }
  const text = instagramText(template, values);
  const result = await attempt(broadcast.id, recipient, () =>
    Meta.instagramSendText(broadcast.channel.externalChannelId, igsid, text)
  );
  if ("outcome" in result) {
    return result.outcome === "stop" ? "stop" : INSTAGRAM_PACE_MS;
  }
  await succeed(broadcast, template, recipient, {
    address: igsid,
    content: text,
    id: result.id,
  });
  return INSTAGRAM_PACE_MS;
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
    const { channel } = broadcast;
    const reviewed = isReviewed(channel);
    const viaPhone = isViaPhone(channel);
    if (reviewed && template.status !== "APPROVED") {
      return pause(
        broadcastId,
        `The template is ${template.status.toLowerCase()} on Meta`
      );
    }
    const run = { failures: 0 };
    const checkEvery = viaPhone ? 1 : CHECK_EVERY;
    while (!stopping) {
      let pace = 0;
      const trouble = whyNoCampaign(channel);
      if (trouble) return pause(broadcastId, trouble);
      if (reviewed) {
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
        viaPhone ? PHONE_BATCH_SIZE : BATCH_SIZE
      );
      if (batch.length === 0) return finishIfDone(broadcastId);

      for (let i = 0; i < batch.length; i++) {
        if (i % checkEvery === 0 || stopping) {
          const leased = await BroadcastRepository.renewLease(
            broadcastId,
            owner
          );
          const status = await BroadcastRepository.statusOf(broadcastId);
          if (stopping || !leased || status !== "RUNNING") {
            await BroadcastRepository.unclaim(batch.slice(i).map((r) => r.id));
            return;
          }
          const complaint = whyNoCampaign(channel);
          if (complaint) {
            await BroadcastRepository.unclaim(batch.slice(i).map((r) => r.id));
            return pause(broadcastId, complaint);
          }
        }
        const outcome = viaPhone
          ? await sendFromPhone(broadcast, template, batch[i], run)
          : reviewed
            ? await sendWhatsapp(broadcast, template, batch[i], pace)
            : await sendInstagram(broadcast, template, batch[i]);
        if (outcome === "stop") {
          await BroadcastRepository.unclaim(
            batch.slice(i + 1).map((r) => r.id)
          );
          return;
        }
        if (outcome > 0 && !stopping) await sleep(outcome);
      }
    }
  } finally {
    await BroadcastRepository.releaseLease(broadcastId, owner).catch(
      () => undefined
    );
  }
}

async function runLane(ids: string[]) {
  for (const id of ids) {
    if (stopping) return;
    try {
      await runBroadcast(id);
    } catch (error) {
      log.error("Campaign queue failed", { error });
    }
  }
}

/** Everything that is due, on every account that is not sending already. */
async function openLanes() {
  const due = new Map<string, string[]>();
  for (const one of await BroadcastRepository.listDue(new Date())) {
    due.set(one.channelId, [...(due.get(one.channelId) ?? []), one.id]);
  }
  for (const [channelId, ids] of due) {
    if (stopping || lanes.has(channelId)) continue;
    lanes.set(
      channelId,
      runLane(ids).finally(() => lanes.delete(channelId))
    );
  }
}

/** Looks for something to send now, unless it is looking already. */
export function kick() {
  if (looking || stopping) return;
  looking = openLanes()
    .catch((error) => log.error("Campaign queue failed", { error }))
    .finally(() => {
      looking = null;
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
  for (const wake of [...asleep]) wake();
  await looking;
  await Promise.all(lanes.values());
}
