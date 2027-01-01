import {
  COMMENT_REPLY_MAX,
  isPublicPlatform,
  type TActionType,
  TASK_TITLE_MAX,
  type TAutomationAction,
  type TAutomationTrigger,
} from "@palaloe/contracts";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import { prisma } from "$pkg/prisma";
import * as AiReply from "./ai-reply";
import { chosen, type TOccasion, writer } from "./automation.match";
import * as AutomationRepository from "./automation.repository";
import * as ContactRepository from "./contact.repository";
import * as Contacts from "./contact.service";
import * as ConversationRepository from "./conversation.repository";
import { openStatusFor, replyBlocker } from "./conversation.service";
import * as Deals from "./deals.service";
import * as Events from "./events.service";
import * as Realtime from "./realtime";
import * as Reply from "./reply";
import { worksIn } from "./sight";
import * as Tasks from "./tasks.service";
import * as Variables from "./variables.service";

/**
 * Runs what happens by itself. Something happened (`TOccasion`), the automations
 * that are for it do what they say, in order, and one that fails says why on
 * itself. What an automation changes does not set off another one.
 */

type TContact = {
  id: string;
  name: string;
  stageId: string | null;
  tags: string[];
};
const CONTACT = { id: true, name: true, stageId: true, tags: true } as const;
const contactAt = (id: string) =>
  prisma.crmContact.findUnique({ where: { id }, select: CONTACT });

export type THappening = Omit<TOccasion, "stageId" | "tags" | "at"> & {
  contact: TContact | null;
  /** What they are called there, as long as they are no contact. */
  name?: string | null;
  /** Someone who is no contact yet becomes one, as soon as there is a reason. */
  meet?: () => Promise<string>;
  /** Writes to them; left out where that is not possible. Throws why it failed. */
  message?: (text: string) => Promise<void>;
  /** Writes under their comment. */
  comment?: (text: string) => Promise<void>;
  conversationId?: string;
  /** What it is about, when it is about a deal. */
  deal?: { id: string; ownerId: string | null };
  /** The trigger that comes along with this one. */
  also?: TAutomationTrigger;
};

/** Without words to wait for, one writes to the same person this often at most. */
const QUIET_MS = 12 * 60 * 60_000;
/** As many as can be given by hand. */
const TAGS_MAX = 20;
const isAnyMessage = (trigger: TAutomationTrigger) =>
  trigger === "message" || trigger === "missed-call";

/** Resolves to whether they were written to, so nobody else has to answer. */
export async function run(
  {
    contact: known,
    name: said = null,
    meet,
    message,
    comment,
    conversationId,
    deal,
    also,
    ...what
  }: THappening,
  /** Only these, when the rest happens another time. */
  only?: (type: TActionType) => boolean
): Promise<{ wrote: boolean }> {
  const all = await AutomationRepository.activeFor(
    also ? [what.trigger, also] : [what.trigger]
  );
  const isAboutFollows = all.some(({ conditions }) =>
    conditions.some(({ field }) => field === "follows")
  );
  const picked = chosen(all, {
    ...what,
    ...(isAboutFollows && conversationId
      ? { follows: await followsIn(conversationId) }
      : {}),
    stageId: known?.stageId ?? null,
    tags: known?.tags ?? [],
    at: new Date(),
  });
  let contact = known;
  const whoever = async (): Promise<TContact> => {
    if (!contact && meet) contact = await contactAt(await meet());
    if (!contact) throw new Error("Nobody to do that for");
    return contact;
  };
  let wrote = false;
  const aboutThem = (): Variables.TAboutWhom => ({
    contactId: contact?.id,
    name: contact?.name ?? said,
    dealId: deal?.id,
    channelId: what.channelId,
  });

  const act = async (
    one: (typeof picked)[number],
    action: TAutomationAction
  ): Promise<boolean> => {
    switch (action.type) {
      case "message": {
        if (!message || writer(picked, "message") !== one) return false;
        const isSpecific = one.conditions.some(
          ({ field, is }) => field === "words" && is
        );
        if (isAnyMessage(one.trigger) && !isSpecific) {
          const since = new Date(Date.now() - QUIET_MS);
          const { id } = await whoever();
          if (!(await AutomationRepository.claimRun(one.id, id, since))) {
            return false;
          }
        }
        await message(await Variables.fillFor(action.text, aboutThem()));
        wrote = true;
        return true;
      }
      case "comment":
        if (!comment || writer(picked, "comment") !== one) return false;
        // For everyone to read: nothing of theirs but their name.
        await comment(
          (
            await Variables.fillFor(action.text, {
              name: contact?.name ?? said,
              channelId: what.channelId,
            })
          ).slice(0, COMMENT_REPLY_MAX)
        );
        return true;
      case "notify": {
        const text = await Variables.fillFor(action.text, aboutThem());
        for (const one of action.to) await tell(one, text);
        return true;
      }
      case "stage":
        return sort(await whoever(), { stageId: action.stageId });
      case "tag": {
        const who = await whoever();
        const tags = [...new Set([...who.tags, ...action.tags])];
        return sort(who, { tags: tags.slice(0, TAGS_MAX) });
      }
      case "untag": {
        const who = await whoever();
        const tags = who.tags.filter((tag) => !action.tags.includes(tag));
        return sort(who, { tags });
      }
      case "assign":
        return handOver(conversationId, action.userId);
      case "hand":
        return handOver(conversationId, action.to);
      case "deal": {
        const who = await whoever();
        // One sale at a time: asking again does not make it two.
        if (await Deals.openOf(who.id)) return false;
        const made = await Deals.add(
          {
            name: who.name.slice(0, 120),
            contactId: who.id,
            stageId: action.stageId,
          },
          { isQuiet: true, doer: Events.AUTOMATION }
        );
        if (!made.ok) throw new Error(made.message);
        return true;
      }
      case "task": {
        const who = await whoever();
        const title = (
          await Variables.fillFor(action.title, aboutThem())
        ).slice(0, TASK_TITLE_MAX);
        if (await Tasks.isWaiting(who.id, title)) return false;
        const made = await Tasks.add(
          {
            title,
            ...dueIn(action.days),
            contactId: who.id,
            dealId: deal?.id ?? (await Deals.openOf(who.id))?.id,
            assignedTo:
              action.userId ??
              deal?.ownerId ??
              (await handlerOf(conversationId)) ??
              null,
          },
          Events.AUTOMATION
        );
        if (!made.ok) throw new Error(made.message);
        return true;
      }
    }
  };

  for (const one of picked) {
    let did = false;
    let problem: string | null = null;
    for (const action of one.actions) {
      if (only && !only(action.type)) continue;
      try {
        if (await act(one, action)) did = true;
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
        log.warn("An automation could not do its part", {
          automation: one.id,
          action: action.type,
          reason: problem,
        });
      }
    }
    if (!did && problem === null) continue;
    await AutomationRepository.update(one.id, {
      problem: problem?.slice(0, 300) ?? null,
      ...(did ? { runs: { increment: 1 } } : {}),
    });
  }
  return { wrote };
}

/** Who follows whom on Instagram, asked of it now; nothing where nobody does. */
async function followsIn(
  conversationId: string
): Promise<TOccasion["follows"]> {
  const chat = await ConversationRepository.findForSending(conversationId);
  if (chat?.platform !== "INSTAGRAM" || !chat.contact.instagramId) {
    return undefined;
  }
  try {
    const { follows } = await Meta.instagramUserProfile(
      chat.channel.externalChannelId,
      chat.contact.instagramId
    );
    return follows;
  } catch (error) {
    log.warn("Instagram did not say who follows whom", { error });
    return undefined;
  }
}

const DAY_MS = 24 * 60 * 60_000;
/** Nine in the morning, that many days from now; by the end of today for none. */
export function dueIn(days: number, now = new Date()) {
  const WIB = 7 * 60 * 60_000;
  const midnight =
    Math.floor((now.getTime() + WIB) / DAY_MS) * DAY_MS - WIB + days * DAY_MS;
  const at = midnight + (days === 0 ? 17 : 9) * 60 * 60_000;
  return {
    dueAt: new Date(Math.max(at, now.getTime())).toISOString(),
    isAllDay: true,
  };
}

const handlerOf = async (conversationId: string | undefined) =>
  conversationId
    ? (await ConversationRepository.findForSending(conversationId))?.assignedTo
    : null;

/** Moves or tags them, here and in every inbox that is open. */
async function sort(
  contact: TContact,
  changes: { stageId: string } | { tags: string[] }
): Promise<boolean> {
  const isNews =
    "stageId" in changes
      ? changes.stageId !== contact.stageId
      : changes.tags.length !== contact.tags.length;
  if (!isNews) return false;
  const { stageId, tags } = contact;
  Object.assign(contact, changes);
  const { category } = await ContactRepository.update(
    contact.id,
    changes,
    Events.AUTOMATION
  );
  await Events.sorted(
    contact.id,
    { stageId, tags },
    contact,
    Events.AUTOMATION
  );
  Realtime.publish(category, "contact_updated", {
    contactId: contact.id,
    changes,
  });
  return true;
}

/** To someone on the team, to whoever comes first there, or to the AI. */
async function handOver(
  conversationId: string | undefined,
  to: string
): Promise<boolean> {
  const chat =
    conversationId &&
    (await ConversationRepository.findForSending(conversationId));
  if (!chat) return false;
  const isAi = to === "AI";
  if (isAi && (await openStatusFor(chat.channelId)) !== "AI_HANDLED") {
    throw new Error("AI replies are off for this account");
  }
  if (!isAi && to !== "TEAM" && !(await worksIn(to, chat.channelId))) {
    throw new Error("They do not work in this channel");
  }
  const { status, assignedTo } = await ConversationRepository.update(
    chat.id,
    {
      status: isAi ? "AI_HANDLED" : "AGENT_HANDLED",
      ...(isAi || to === "TEAM" ? {} : { assignedTo: to }),
    },
    Events.AUTOMATION
  );
  if (status === chat.status && assignedTo === chat.assignedTo) return false;
  Realtime.publish(chat.platform, "conversation_updated", {
    conversationId: chat.id,
    status,
    assignedTo,
  });
  return true;
}

/** Someone who wants to know, in their own chat with us. */
async function tell(
  { contactId, channelId }: { contactId: string; channelId: string },
  text: string
) {
  const chat = await Contacts.openChat(contactId, channelId, {
    byItself: true,
    inPrivate: true,
  });
  if (!chat.ok) throw new Error(chat.message);
  await writeIn(chat.data.id)(text);
}

/**
 * For what nobody asked there: a stage that changed, a deal that was won. In a place
 * everyone reads that is nobody's business, so nothing is written.
 */
const unasked = (chat: { id: string; platform: string } | null | undefined) =>
  chat && !isPublicPlatform(chat.platform) ? { message: writeIn(chat.id) } : {};

/** Writes in a chat, as far as the platform lets us now. */
const writeIn = (conversationId: string) => async (text: string) => {
  const chat = await ConversationRepository.findForSending(conversationId);
  if (!chat) throw new Error("The chat is gone");
  const trouble =
    replyBlocker(chat) ?? (await Reply.send(chat, text, { sender: "AGENT" }));
  if (trouble) throw new Error(trouble);
};

// --- What happens -----------------------------------------------------------------

/** A mailbox or a shop brings what came in while we were away: too late for these. */
const FRESH_MS = 15 * 60_000;

/** A customer wrote. The AI answers when it has the chat and nothing else did. */
export async function onMessage(chat: {
  id: string;
  channelId: string;
  contactId: string;
  text: string;
  at: Date;
  /** Their first one ever here. */
  isFirst: boolean;
  /** Not for the AI: it is not sure that they wrote it. */
  isForPeople?: boolean;
}): Promise<void> {
  let wrote = false;
  if (Date.now() - chat.at.getTime() < FRESH_MS) {
    try {
      ({ wrote } = await run({
        trigger: "message",
        ...(chat.isFirst ? { also: "first-message" as const } : {}),
        channelId: chat.channelId,
        text: chat.text,
        contact: await contactAt(chat.contactId),
        conversationId: chat.id,
        message: writeIn(chat.id),
      }));
    } catch (error) {
      // Never at the cost of the message itself.
      log.error("The automations did not run", { error });
    }
  }
  if (wrote || chat.isForPeople) return;
  const now = await ConversationRepository.statusOf(chat.id);
  if (now === "AI_HANDLED") AiReply.schedule(chat.id);
}

export async function onMissedCall(chat: {
  id: string;
  channelId: string;
  contactId: string;
}): Promise<void> {
  await run({
    trigger: "missed-call",
    channelId: chat.channelId,
    contact: await contactAt(chat.contactId),
    conversationId: chat.id,
    message: writeIn(chat.id),
  });
}

/** Someone on the team moved a contact on, or gave them a tag. */
export async function onSorted(
  contactId: string,
  before: { stageId: string | null; tags: string[] }
): Promise<void> {
  const contact = await contactAt(contactId);
  if (!contact) return;
  const newTags = contact.tags.filter((tag) => !before.tags.includes(tag));
  const isMoved =
    contact.stageId !== null && contact.stageId !== before.stageId;
  if (!isMoved && newTags.length === 0) return;
  const chat = await ConversationRepository.latestOf(contactId);
  const base = {
    channelId: chat?.channelId ?? null,
    conversationId: chat?.id,
    ...unasked(chat),
  };
  if (isMoved) await run({ ...base, trigger: "stage", contact });
  if (newTags.length > 0) {
    await run({ ...base, trigger: "tag", contact, newTags });
  }
}

/** A deal came to a stage, or is over. */
Deals.whenTurned(async (deal, trigger) => {
  const contact = deal.contact ? await contactAt(deal.contact.id) : null;
  const chat = contact && (await ConversationRepository.latestOf(contact.id));
  await run(
    {
      trigger,
      channelId: chat?.channelId ?? null,
      conversationId: chat?.id,
      contact,
      deal,
      dealStageId: deal.stageId,
      ...unasked(chat),
    },
    // The rest is for someone, and this deal is with nobody.
    contact ? undefined : (type) => type === "notify"
  );
});
