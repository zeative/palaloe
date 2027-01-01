import type {
  TCrmCreateContactRequest,
  TCrmUpdateContactRequest,
  TFieldValues,
} from "@palaloe/contracts";
import {
  CRM_PLATFORMS,
  isPublicPlatform,
  isViaPhone,
} from "@palaloe/contracts";
import { type Failure, fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { whyNot } from "$pkg/connections";
import { log } from "$pkg/logger";
import { addressOf } from "$pkg/whatsapp-web";
import * as AiSettingsRepository from "./ai-settings.repository";
import * as Automations from "./automation.engine";
import * as ContactRepository from "./contact.repository";
import * as ConversationRepository from "./conversation.repository";
import type { TContactListQuery } from "./crm.validation";
import * as Events from "./events.service";
import * as Fields from "./fields.service";
import { isObject } from "./read";
import * as Realtime from "./realtime";
import * as Sight from "./sight";
import { touchConversation } from "./webhook.service";

const NOT_FOUND = () => fail("Contact not found", 404);

export async function list(query: TContactListQuery): Promise<Result<unknown>> {
  return ok(await ContactRepository.list(query));
}

export async function getById(id: string): Promise<Result<unknown>> {
  const contact = await ContactRepository.findById(id);
  if (!contact) return NOT_FOUND();
  return ok(contact);
}

/** What the company's own system calls them, which only the open API sets. */
type TOwnId = { externalId?: string | null };
type TContactRow = Awaited<ReturnType<typeof ContactRepository.create>>;

/** 409 when another contact is already reached that way. */
async function findHandleConflict(
  data: TOwnId & {
    noWhatsapp?: string | null;
    instagramUsername?: string | null;
    email?: string | null;
  },
  exceptId?: string
): Promise<Failure | null> {
  if (data.externalId) {
    const owner = await ContactRepository.findByExternalId(data.externalId);
    if (owner && owner.id !== exceptId) {
      return fail(`${owner.name} already has this externalId`, 409, [
        { field: "externalId", message: "Already used by another contact" },
      ]);
    }
  }
  if (data.email) {
    const owner = await ContactRepository.findByEmail(data.email);
    if (owner && owner.id !== exceptId) {
      return fail(`${owner.name} already has this address`, 409, [
        { field: "email", message: "Already used by another contact" },
      ]);
    }
  }
  if (data.noWhatsapp) {
    const owner = await ContactRepository.findByWhatsapp(data.noWhatsapp, null);
    if (owner && owner.id !== exceptId) {
      return fail(`${owner.name} already uses this WhatsApp number`, 409, [
        { field: "noWhatsapp", message: "Already used by another contact" },
      ]);
    }
  }
  if (data.instagramUsername) {
    const owner = await ContactRepository.findByInstagramUsername(
      data.instagramUsername
    );
    if (owner && owner.id !== exceptId) {
      return fail(`${owner.name} already uses this Instagram username`, 409, [
        {
          field: "instagramUsername",
          message: "Already used by another contact",
        },
      ]);
    }
  }
  return null;
}

/** `keepsAll`: each way to reach them, and not only the one for their channel. */
export async function create(
  data: TCrmCreateContactRequest & TOwnId,
  { keepsAll = false } = {}
): Promise<Result<TContactRow>> {
  const conflict = await findHandleConflict(data);
  if (conflict) return conflict;
  const fields = await Fields.filled("contact", {}, data.fields);
  if (!fields.ok) return fields;
  const contact = await ContactRepository.create({
    name: data.name,
    category: data.category,
    ...(data.stageId ? { stageId: data.stageId } : {}),
    noWhatsapp:
      keepsAll || data.category === "WHATSAPP" ? data.noWhatsapp : null,
    instagramUsername:
      keepsAll || data.category === "INSTAGRAM" ? data.instagramUsername : null,
    email: data.email ?? null,
    tags: data.tags ?? [],
    companyId: data.companyId,
    ownerId: Sight.ownerOfNew(data.ownerId),
    externalId: data.externalId,
    fields: fields.data,
  });
  return ok(contact);
}

export async function update(
  id: string,
  data: TCrmUpdateContactRequest & TOwnId
): Promise<Result<TContactRow>> {
  const existing = await ContactRepository.findRowById(id);
  if (!existing) return NOT_FOUND();
  const conflict = await findHandleConflict(data, id);
  if (conflict) return conflict;

  // An omitted key leaves the column alone; null clears it.
  const changes: Parameters<typeof ContactRepository.update>[1] = {};
  if (data.name !== undefined) changes.name = data.name;
  if (data.category !== undefined) changes.category = data.category;
  if (data.stageId !== undefined) changes.stageId = data.stageId;
  if (data.email !== undefined) changes.email = data.email;
  if (data.tags !== undefined) changes.tags = data.tags;
  if (data.companyId !== undefined) changes.companyId = data.companyId;
  if (data.ownerId !== undefined) changes.ownerId = data.ownerId;
  if (data.externalId !== undefined) changes.externalId = data.externalId;
  if (data.fields !== undefined) {
    const fields = await Fields.filled("contact", existing.fields, data.fields);
    if (!fields.ok) return fields;
    changes.fields = fields.data;
  }
  if (data.instagramUsername !== undefined) {
    changes.instagramUsername = data.instagramUsername;
  }
  if (
    data.noWhatsapp !== undefined &&
    data.noWhatsapp !== existing.noWhatsapp
  ) {
    // The number is what WhatsApp addresses: once an admin changes it,
    // the stored WhatsApp user ID belongs to someone else.
    changes.noWhatsapp = data.noWhatsapp;
    changes.waUserId = null;
  }
  let updated: Awaited<ReturnType<typeof ContactRepository.update>>;
  try {
    updated = await ContactRepository.update(id, changes);
  } catch (error) {
    // Someone threw the stage or the company away meanwhile.
    if (isObject(error) && error.code === "P2003") {
      return fail(
        data.companyId ? "That company is gone" : "That stage is gone",
        409
      );
    }
    throw error;
  }
  const { name, stageId, tags, email, company, ownerId } = updated;
  await Events.sorted(id, existing, updated);
  if (existing.companyId !== (company?.id ?? null)) {
    await Events.happened({ contactId: id }, { event: "company", to: company });
  }
  if (existing.ownerId !== ownerId) {
    await Events.happened({ contactId: id }, { event: "owner", to: ownerId });
  }
  Realtime.publish(updated.category, "contact_updated", {
    contactId: id,
    changes: {
      name,
      stageId,
      tags,
      email,
      company,
      ownerId,
      fields: updated.fields as TFieldValues,
    },
  });
  // Nobody has to wait for what follows from it.
  void Automations.onSorted(id, existing).catch((error) =>
    log.error("The automations did not run", { error })
  );
  return ok(updated);
}

const PUBLIC = CRM_PLATFORMS.filter(isPublicPlatform);

/**
 * Their chat, to write to them: on that account, or the one they were in last. A
 * number linked by its QR code can write first, and so can a mailbox; everyone
 * else waits for the customer, or sends a template.
 */
export async function openChat(
  id: string,
  channelId?: string,
  {
    byItself = false,
    inPrivate = false,
  }: {
    /** An automation: what whoever set it off may see has nothing to do with it. */
    byItself?: boolean;
    /** Nobody looks at the chat before they write: not where everyone can read it. */
    inPrivate?: boolean;
  } = {}
): Promise<Result<{ id: string }>> {
  const sees = (account: string) => byItself || Sight.seesAccount(account);
  const contact = await ContactRepository.findRowById(id);
  if (!contact) return NOT_FOUND();
  if (channelId && !sees(channelId)) {
    return fail("Pick a connected channel", 422);
  }
  const there = channelId
    ? await ConversationRepository.findByChannelAndContact(channelId, id)
    : await ConversationRepository.latestOf(id, {
        ...(byItself ? {} : Sight.ofAccounts()),
        ...(inPrivate ? { platform: { notIn: PUBLIC } } : {}),
      });
  if (there && inPrivate && isPublicPlatform(there.platform)) {
    return fail("Everyone would read that on Threads. Pick another way.", 422);
  }
  if (there) return ok({ id: there.id });
  const channels = (await AiSettingsRepository.listChannels()).filter(
    (one) =>
      !whyNot(one) && sees(one.id) && (!channelId || one.id === channelId)
  );
  const phone = contact.noWhatsapp && channels.find(isViaPhone);
  const mailbox =
    contact.email && channels.find(({ type }) => type === "EMAIL");
  const way = phone
    ? {
        channelId: phone.id,
        platform: "WHATSAPP" as const,
        externalId: addressOf(contact.noWhatsapp as string),
      }
    : mailbox
      ? {
          channelId: mailbox.id,
          platform: "EMAIL" as const,
          externalId: contact.email as string,
        }
      : null;
  if (!way) {
    return fail(
      contact.noWhatsapp
        ? "They have not written yet. Reach them with a template campaign."
        : contact.email
          ? "They have not written yet. Connect your email to write first."
          : "They have not written yet. Instagram lets customers go first.",
      422
    );
  }
  const { conversation } = await touchConversation({
    ...way,
    contactId: id,
    at: new Date(),
    sender: "AGENT",
  });
  return ok({ id: conversation.id });
}

export async function remove(id: string): Promise<Result<unknown>> {
  const existing = await ContactRepository.findById(id);
  if (!existing) return NOT_FOUND();
  await ContactRepository.remove(id);
  await Activity.note("contact_deleted", { about: existing.name });
  return ok({ id });
}
