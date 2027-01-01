import {
  CRM_REPLY_WINDOW_MS,
  type crmCreateBroadcastSchema,
  type crmPreviewImportSchema,
  formatWhatsappNumber,
  isReviewed,
  isViaPhone,
} from "@palaloe/contracts";
import type { z } from "zod";
import type { CrmPlatform } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { whyNoCampaign } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as BroadcastQueue from "./broadcast.queue";
import * as BroadcastRepository from "./broadcast.repository";
import * as ChannelRepository from "./channel.repository";
import type {
  TBroadcastPreviewQuery,
  TBroadcastRecipientsQuery,
} from "./crm.validation";
import { isSample } from "./sample-id";
import * as Sight from "./sight";
import { authorNames } from "./snippet.repository";
import * as TemplateRepository from "./template.repository";
import { resolveVariables } from "./template-message";

/**
 * Campaigns: one template sent to many contacts. A campaign is made as a
 * draft with its recipients fixed (and their variables resolved) at that
 * moment; starting it queues it for `broadcast.queue`, which sends it.
 */

type TCreateBroadcast = z.output<typeof crmCreateBroadcastSchema>;
type TBroadcastRow = NonNullable<
  Awaited<ReturnType<typeof BroadcastRepository.findById>>
>;
type TDeliveryStatus = "SENT" | "DELIVERED" | "READ" | "FAILED";

const NOT_FOUND = () => fail("Campaign not found", 404);

const UNPROCESSABLE = (message: string, field?: string) =>
  fail(message, 422, field ? [{ field, message }] : undefined);

const CONFLICT = (message: string) => fail(message, 409);

async function withAuthors(rows: TBroadcastRow[]) {
  const names = await authorNames([
    ...new Set(rows.map((row) => row.createdById).filter(Boolean)),
  ] as string[]);
  return rows.map(({ lockedAt: _l, lockedBy: _b, ...row }) => {
    const fullName = row.createdById ? names.get(row.createdById) : undefined;
    return {
      ...row,
      createdBy:
        row.createdById && fullName ? { id: row.createdById, fullName } : null,
    };
  });
}

/** One of theirs: no marketplace, nor the sample shop, which has nobody behind it. */
function isCampaignChannel<
  T extends { id: string; type: string; externalChannelId: string },
>(channel: T): channel is T & { type: "WHATSAPP" | "INSTAGRAM" } {
  return (
    (channel.type === "WHATSAPP" || channel.type === "INSTAGRAM") &&
    !isSample(channel.id) &&
    Sight.seesAccount(channel.id)
  );
}

function audienceFilter(
  channel: {
    id: string;
    type: "WHATSAPP" | "INSTAGRAM";
    externalChannelId: string;
  },
  {
    filterStages,
    filterTags,
    onlyKnown,
  }: { filterStages: string[]; filterTags: string[]; onlyKnown: boolean },
  windowStart: Date | null = null
): BroadcastRepository.TAudienceFilter {
  return {
    channelId: channel.id,
    channelType: channel.type,
    viaPhone: isViaPhone(channel),
    onlyKnown,
    filterStages,
    filterTags,
    windowStart,
  };
}

export async function preview(
  query: TBroadcastPreviewQuery
): Promise<Result<unknown>> {
  const channel = await ChannelRepository.findById(query.channelId);
  if (!channel || !isCampaignChannel(channel)) {
    return UNPROCESSABLE("Pick a WhatsApp or Instagram channel", "channelId");
  }
  const where = BroadcastRepository.audienceWhere(
    audienceFilter(channel, query)
  );
  const [count, sample] = await Promise.all([
    BroadcastRepository.countAudience(where),
    BroadcastRepository.sampleAudience(where),
  ]);
  if (isViaPhone(channel)) {
    const known = query.onlyKnown
      ? count
      : await BroadcastRepository.countAudience(
          BroadcastRepository.audienceWhere(
            audienceFilter(channel, { ...query, onlyKnown: true })
          )
        );
    return ok({ count, strangers: count - known, preview: sample });
  }
  if (channel.type === "WHATSAPP") {
    return ok({ count, preview: sample });
  }
  // Instagram: who the campaign is made for, and who it can reach right now.
  const reachable = await BroadcastRepository.countAudience(
    BroadcastRepository.audienceWhere(
      audienceFilter(channel, query, new Date(Date.now() - CRM_REPLY_WINDOW_MS))
    )
  );
  return ok({
    count,
    inWindowCount: reachable,
    audience: { total: count, reachable, skipped: count - reachable },
    preview: sample,
  });
}

/** One entry per number; the first name given for it wins. */
function uniqueByPhone(contacts: { phone: string; name: string | null }[]) {
  const byPhone = new Map<string, string | null>();
  for (const contact of contacts) {
    if (!byPhone.has(contact.phone)) byPhone.set(contact.phone, contact.name);
  }
  return byPhone;
}

export async function previewImport({
  contacts,
  channelId,
}: z.output<typeof crmPreviewImportSchema>): Promise<Result<unknown>> {
  const byPhone = uniqueByPhone(contacts);
  const phones = [...byPhone.keys()];
  const [matched, channel] = await Promise.all([
    BroadcastRepository.findContactsByPhones(phones),
    channelId ? ChannelRepository.findById(channelId) : null,
  ]);
  return ok({
    total: byPhone.size,
    matched: matched.length,
    newPhones: byPhone.size - matched.length,
    ...(channel && isViaPhone(channel)
      ? {
          strangers:
            byPhone.size -
            (await BroadcastRepository.countKnown(channel.id, phones)),
        }
      : {}),
  });
}

/** The imported numbers as contacts: existing ones found, the rest created. */
async function importContacts(
  contacts: { phone: string; name: string | null }[]
) {
  const byPhone = uniqueByPhone(contacts);
  const phones = [...byPhone.keys()];
  const existing = await BroadcastRepository.findContactsByPhones(phones);
  const known = new Set(existing.map((contact) => contact.noWhatsapp));
  await BroadcastRepository.createContacts(
    phones
      .filter((phone) => !known.has(phone))
      .map((phone) => ({
        noWhatsapp: phone,
        name: byPhone.get(phone) || formatWhatsappNumber(phone),
      }))
  );
  return BroadcastRepository.findContactsByPhones(phones);
}

export async function create(
  data: TCreateBroadcast,
  authorId: string
): Promise<Result<unknown>> {
  const template = await TemplateRepository.findById(data.templateId);
  if (!template) return UNPROCESSABLE("Pick a template", "templateId");
  if (template.channelId !== data.channelId) {
    return UNPROCESSABLE(
      "That template belongs to another channel",
      "templateId"
    );
  }
  const channel = template.channel;
  if (!isCampaignChannel(channel)) {
    return UNPROCESSABLE("Pick a WhatsApp or Instagram channel", "channelId");
  }
  if (isReviewed(channel) && template.status !== "APPROVED") {
    return UNPROCESSABLE(
      "Meta has not approved this template yet",
      "templateId"
    );
  }
  const imported = data.importedContacts ?? [];
  if (imported.length > 0 && channel.type !== "WHATSAPP") {
    return UNPROCESSABLE(
      "Instagram campaigns go to contacts who messaged in the last 24 hours, not to an imported list",
      "importedContacts"
    );
  }
  const missing = template.bodyVariables.filter(
    (name) => !data.variableMapping[name]?.trim()
  );
  if (missing.length > 0) {
    return UNPROCESSABLE(
      `Choose a value for ${missing.map((name) => `{{${name}}}`).join(", ")}`,
      "variableMapping"
    );
  }
  if (data.scheduledAt && data.scheduledAt.getTime() < Date.now() - 60_000) {
    return UNPROCESSABLE("Pick a time in the future", "scheduledAt");
  }
  const mapping = Object.fromEntries(
    template.bodyVariables.map((name) => [name, data.variableMapping[name]])
  );

  const audience =
    imported.length > 0
      ? await importContacts(imported)
      : await BroadcastRepository.listAudience(
          BroadcastRepository.audienceWhere(audienceFilter(channel, data))
        );
  if (audience.length === 0) {
    return UNPROCESSABLE("No contacts match this campaign's recipients");
  }
  if (audience.length > BroadcastRepository.MAX_AUDIENCE) {
    return UNPROCESSABLE(
      `More than ${BroadcastRepository.MAX_AUDIENCE.toLocaleString("en")} contacts match: narrow the filter`
    );
  }

  const id = await BroadcastRepository.create(
    {
      name: data.name,
      templateId: template.id,
      channelId: channel.id,
      filterStages: imported.length > 0 ? [] : data.filterStages,
      filterTags: imported.length > 0 ? [] : data.filterTags,
      onlyKnown: imported.length === 0 && isViaPhone(channel) && data.onlyKnown,
      variableMapping: mapping,
      status: "DRAFT",
      scheduledAt: data.scheduledAt ?? null,
      createdById: authorId,
    },
    audience.map((contact) => ({
      contactId: contact.id,
      variables: resolveVariables(mapping, contact),
    }))
  );
  log.info("Campaign created", {
    broadcastId: id,
    recipients: audience.length,
  });
  return getById(id);
}

export async function list(platform?: CrmPlatform): Promise<Result<unknown>> {
  return ok(await withAuthors(await BroadcastRepository.listAll(platform)));
}

export async function getById(id: string): Promise<Result<unknown>> {
  const row = await BroadcastRepository.findById(id);
  if (!row) return NOT_FOUND();
  const [broadcast] = await withAuthors([row]);
  return ok(broadcast);
}

export async function recipients(
  id: string,
  query: TBroadcastRecipientsQuery
): Promise<Result<unknown>> {
  if (!(await BroadcastRepository.findById(id))) return NOT_FOUND();
  return ok(await BroadcastRepository.listRecipients(id, query));
}

/** Queues a draft, or resumes a paused campaign. */
export async function start(id: string): Promise<Result<unknown>> {
  const row = await BroadcastRepository.findById(id);
  if (!row) return NOT_FOUND();
  if (row.status !== "DRAFT" && row.status !== "PAUSED") {
    return CONFLICT("Only a draft or paused campaign can be started");
  }
  const template = row.templateId
    ? await TemplateRepository.findById(row.templateId)
    : null;
  if (!template) {
    return UNPROCESSABLE("The campaign's template was deleted");
  }
  if (isReviewed(row.channel) && template.status !== "APPROVED") {
    return UNPROCESSABLE(
      `The template is ${template.status.toLowerCase()} on Meta, not approved`
    );
  }
  const trouble = whyNoCampaign(row.channel);
  if (trouble) return UNPROCESSABLE(trouble);

  const started = await BroadcastRepository.transition(
    id,
    ["DRAFT", "PAUSED"],
    { status: "QUEUED", problem: null }
  );
  if (!started) return CONFLICT("The campaign changed meanwhile; reload it");
  BroadcastQueue.kick();
  await Activity.note("campaign_started", { about: row.name });
  return getById(id);
}

export async function pause(id: string): Promise<Result<unknown>> {
  if (!(await BroadcastRepository.findById(id))) return NOT_FOUND();
  const paused = await BroadcastRepository.transition(
    id,
    ["QUEUED", "RUNNING"],
    { status: "PAUSED" }
  );
  if (!paused)
    return CONFLICT("Only a queued or sending campaign can be paused");
  return getById(id);
}

/** Stops for good; recipients not sent to yet stay pending. */
export async function cancel(id: string): Promise<Result<unknown>> {
  if (!(await BroadcastRepository.findById(id))) return NOT_FOUND();
  const canceled = await BroadcastRepository.transition(
    id,
    ["DRAFT", "QUEUED", "RUNNING", "PAUSED"],
    { status: "CANCELED", completedAt: new Date() }
  );
  if (!canceled) return CONFLICT("This campaign has already ended");
  return getById(id);
}

/**
 * Counts a WhatsApp receipt toward the campaign that sent the message. A
 * recipient only moves forward (SENT → DELIVERED → READ); a late or repeated
 * receipt changes nothing.
 */
export async function applyWhatsappReceipt(
  externalMessageId: string,
  next: TDeliveryStatus,
  at: Date,
  error: string | null
) {
  if (next === "SENT") return;
  const recipient =
    await BroadcastRepository.findRecipientByExternalId(externalMessageId);
  if (!recipient) return;
  if (next === "DELIVERED") {
    await BroadcastRepository.moveRecipient(recipient, ["SENT"], "DELIVERED", {
      deliveredAt: at,
    });
  } else if (next === "READ") {
    await BroadcastRepository.moveRecipient(
      recipient,
      ["SENT", "DELIVERED"],
      "READ",
      { readAt: at }
    );
  } else {
    await BroadcastRepository.moveRecipient(recipient, ["SENT"], "FAILED", {
      errorMessage: (error ?? "Not delivered").slice(0, 500),
    });
  }
}
