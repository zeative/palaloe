import {
  CALL_FRAME,
  CALL_RATE,
  CRM_AI_LANGUAGE_AUTO,
  isViaPhone,
  type TCall,
  type TCallOutcome,
  type TCallReadiness,
  type TCallRecord,
} from "@palaloe/contracts";
import type { CrmPlatform } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Connections from "$modules/connections/service";
import * as Webhooks from "$modules/developers/webhooks.service";
import * as Shapes from "$modules/open/shapes";
import type { TTool } from "$pkg/ai";
import { accountsOf, whyNot } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as MetaCalls from "$pkg/meta/calls";
import { prisma } from "$pkg/prisma";
import * as Voice from "$pkg/voice";
import type { TLine, TLineHandlers } from "$pkg/voice/line";
import { bytesOf, Mouth, samplesOf } from "$pkg/voice/pcm";
import { listenForCalls } from "$pkg/whatsapp-web";
import * as WebCalls from "$pkg/whatsapp-web/calls";
import { buildCallPrompt } from "./ai-call-prompt";
import { settingsFor } from "./ai-compose";
import * as Providers from "./ai-providers.service";
import { escalate, tooMany } from "./ai-reply";
import * as AiSpent from "./ai-spent";
import { runTool, type TToolContext } from "./ai-tools";
import * as Automations from "./automation.engine";
import { languagesOf, phrasesIn } from "./call-language";
import * as ChannelRepository from "./channel.repository";
import * as ConversationRepository from "./conversation.repository";
import { MESSAGE_SELECT } from "./conversation.repository";
import type { TConversationForSending } from "./conversation.service";
import * as Events from "./events.service";
import * as KnowledgeIndexer from "./knowledge.indexer";
import * as McpServers from "./mcp.service";
import * as Memory from "./memory.service";
import * as Outbound from "./outbound";
import * as OwnTools from "./own-tools.service";
import { personOf } from "./person";
import * as Realtime from "./realtime";
import { isSample } from "./sample-id";
import * as Sight from "./sight";
import { textOf } from "./text-of";
import { announceMessage, touchConversation } from "./webhook.service";

/**
 * Calls. Whatever carries one (WhatsApp through Meta, or a number linked by its
 * QR code), its sound comes to this server as frames of 60 ms and goes on to
 * whoever speaks for the shop: a person, over a socket from their browser, or
 * the AI, over one to its provider. That makes one of them handing over to the
 * other a matter of plugging it in elsewhere.
 *
 * Calls going on are kept in memory: with this process they end anyway.
 */

/** Nobody lets a phone ring longer; the platforms give up by then too. */
const RING_MS = 60_000;
/** Time for someone on the team to be quicker than the AI. */
const AI_WAITS_MS = 4_000;
/** Of that, what it takes the AI to have its first words ready. */
const AI_PREPARES_MS = 2_800;
/** Kept of what they say before the AI listens, in frames: ten seconds. */
const EARLY = 167;
/** By then somebody was heard, or the sound does not get here. */
const DEAF_MS = 15_000;
/** A word is more frames than this; less is a crackle. */
const SOME = 8;
/** What it says last is heard to the end. */
const GOODBYE_MS = 1_500;
/** By then it is no question any more. */
const AI_CALL_MINUTES = 30;
/** A browser that lost its connection gets this long to come back. */
const RETURN_MS = 12_000;
/** How far a person's sound may fall behind before it skips ahead. */
const LATE_MS = 300;
const MAX_LINES = 400;
/** What the shop wrote down is known by heart up to this many characters. */
const BY_HEART = 24_000;
const HISTORY = 12;

type TTalker =
  | {
      kind: "person";
      userId: string;
      play: ((frame: Uint8Array) => void) | null;
      hangUp: (() => void) | null;
      gone: ReturnType<typeof setTimeout> | null;
    }
  | TAiTalker;

type TAiTalker = {
  kind: "ai";
  voice: Voice.TVoice | null;
  isBriefed: boolean;
  /** What they said before it could hear. */
  early: Int16Array[];
  /** Its first words, thought of while the phone still rings. */
  sound: Int16Array[];
  lines: TCall["lines"];
  leaving: ReturnType<typeof setTimeout> | null;
  isCounted: boolean;
};
const newAi = (): TAiTalker => ({
  kind: "ai",
  voice: null,
  isBriefed: false,
  early: [],
  sound: [],
  lines: [],
  leaving: null,
  isCounted: false,
});

type TLive = {
  call: TCall;
  /** The platform's name for it. */
  external: string | null;
  /** Picks up, or turns it away; null for a call of ours. */
  ringing: {
    answer: (on: TLineHandlers) => Promise<TLine>;
    decline: () => Promise<unknown>;
  } | null;
  /** What Meta's side answers a call of ours with. */
  pickedUp?: (sdp: string) => Promise<void>;
  line: TLine | null;
  mouth: Mouth;
  talker: TTalker | null;
  /** The AI, getting ready to pick up. */
  ready: TAiTalker | null;
  /** What came of their sound, in frames: how many, and how many were not silence. */
  sound: { frames: number; loud: number };
  timers: Set<ReturnType<typeof setTimeout>>;
  /** Nobody is told of it: calls are off on this account. */
  isQuiet: boolean;
  about: string | null;
  /** How long the AI took to think and to speak, answer by answer. */
  waits: [think: number, speak: number][];
};
const live = new Map<string, TLive>();

const byExternal = (external: string) =>
  [...live.values()].find((one) => one.external === external);
const after = (one: TLive, ms: number, run: () => void) => {
  const timer = setTimeout(() => {
    one.timers.delete(timer);
    run();
  }, ms);
  timer.unref();
  one.timers.add(timer);
  return timer;
};

function tell({ call, isQuiet }: TLive) {
  if (!isQuiet) Realtime.publish(call.platform, "call_changed", { call });
}

const record = ({ call }: TLive): TCallRecord => ({
  type: "call",
  direction: call.direction,
  outcome: call.outcome,
  seconds: call.answeredAt
    ? Math.round((Date.now() - Date.parse(call.answeredAt)) / 1000)
    : 0,
  by: call.by === null ? null : call.by === "ai" ? "ai" : "agent",
  ...(call.lines.length > 0 ? { lines: call.lines } : {}),
});

// --- Beginning ------------------------------------------------------------------

/** Puts a call in the chat, and keeps it at hand while it lasts. */
async function begin(
  input: {
    conversation: { id: string };
    contact: TCall["contact"];
    channel: { id: string; type: CrmPlatform };
    direction: "in" | "out";
    external: string | null;
    userId?: string;
    ringing?: TLive["ringing"];
    isQuiet?: boolean;
    about?: string | null;
  },
  isNew = false
): Promise<TLive> {
  const { conversation, channel, direction } = input;
  const message = await ConversationRepository.createMessage({
    conversationId: conversation.id,
    sender: direction === "in" ? "USER" : "AGENT",
    senderUserId: input.userId ?? null,
    content: "",
    externalMessageId: input.external && `call:${input.external}`,
    native: { type: "call", direction, outcome: null, seconds: 0, by: null },
  });
  const one: TLive = {
    call: {
      id: message.id,
      conversationId: conversation.id,
      platform: channel.type,
      channelId: channel.id,
      contact: {
        id: input.contact.id,
        name: input.contact.name,
        avatarUrl: input.contact.avatarUrl,
      },
      direction,
      state: "ringing",
      outcome: null,
      by: null,
      answeredAt: null,
      lines: [],
    },
    external: input.external,
    ringing: input.ringing ?? null,
    line: null,
    mouth: new Mouth(
      (frame) => one.line?.say(frame),
      undefined,
      () => one.line?.isSteady === true
    ),
    talker: null,
    ready: null,
    sound: { frames: 0, loud: 0 },
    timers: new Set(),
    isQuiet: input.isQuiet ?? false,
    about: input.about ?? null,
    waits: [],
  };
  live.set(message.id, one);
  after(one, RING_MS, () => {
    if (one.call.state === "ringing") void end(one, "missed");
  });
  await announceMessage(channel.type, conversation.id, message, isNew);
  tell(one);
  return one;
}

/** Someone calls. Resolves once it rings here; false when it is known already. */
export async function rings(input: {
  channel: { id: string; type: CrmPlatform; calls: "OFF" | "TEAM" | "AI" };
  contactId: string;
  externalId: string;
  external: string;
  answer: (on: TLineHandlers) => Promise<TLine>;
  decline: () => Promise<unknown>;
}): Promise<void> {
  const { channel, external } = input;
  const known = await ConversationRepository.findMessageByExternalId(
    `call:${external}`
  );
  if (known) return;
  const { conversation, created } = await touchConversation({
    channelId: channel.id,
    platform: channel.type,
    contactId: input.contactId,
    externalId: input.externalId,
    at: new Date(),
    sender: "USER",
  });
  const full = await ConversationRepository.findForSending(conversation.id);
  if (!full) return;
  const one = await begin(
    {
      conversation,
      contact: full.contact,
      channel,
      direction: "in",
      external,
      ringing: { answer: input.answer, decline: input.decline },
      isQuiet: channel.calls === "OFF",
    },
    created
  );
  if (channel.calls === "AI") {
    const isRinging = () => one.call.state === "ringing" && !one.call.by;
    const pickUp = async () => {
      // It goes on ringing for the team.
      const enough = await tooMany({ ...conversation, contact: full.contact });
      if (enough) {
        log.warn("The AI lets a call ring", { reason: enough });
        return;
      }
      if (!isRinging()) return;
      prepare(one);
      after(one, AI_PREPARES_MS, () => {
        if (!isRinging()) return;
        answerAs(one, "ai").catch((error) =>
          log.error("The AI could not pick up", { error })
        );
      });
    };
    after(one, AI_WAITS_MS - AI_PREPARES_MS, () => {
      pickUp().catch((error) =>
        log.error("The AI could not pick up", { error })
      );
    });
  }
}

/** It knows whom it speaks to, and what to say first, by the time it picks up. */
function prepare(one: TLive) {
  one.ready = newAi();
  void brief(one, one.ready);
}

const handlers = (one: TLive): TLineHandlers => ({
  heard: (frame) => {
    const { talker } = one;
    one.sound.frames++;
    if (frame.some((sample) => Math.abs(sample) > 200)) one.sound.loud++;
    if (talker?.kind === "person") talker.play?.(bytesOf(frame));
    else if (talker?.voice) talker.voice.hear(frame);
    // Their "halo?" while it gets ready is heard as well.
    else if (talker && talker.early.push(frame) > EARLY) talker.early.shift();
  },
  answered: () => {
    if (one.call.state === "active" || one.call.state === "ended") return;
    one.call.state = "active";
    one.call.answeredAt = new Date().toISOString();
    one.mouth.start();
    tell(one);
    after(one, DEAF_MS, () => {
      if (one.sound.loud < SOME) {
        log.warn("Nothing is heard on a call", { ...one.sound });
      }
    });
    if (one.talker?.kind !== "ai") return;
    if (!one.talker.isBriefed) void brief(one, one.talker);
    countMinutes(one, one.talker);
  },
  ended: () => void end(one, one.call.answeredAt ? "answered" : "missed"),
});

async function answerAs(one: TLive, who: "ai" | string): Promise<void> {
  if (!one.ringing) throw new Error("This call is not ours to answer");
  const { answer } = one.ringing;
  one.call.by = who === "ai" ? "ai" : { userId: who };
  one.call.state = "connecting";
  plugIn(one, who);
  tell(one);
  try {
    const line = await answer(handlers(one));
    // They may have hung up while we were picking up.
    if (one.call.outcome) await line.hangUp();
    else one.line = line;
  } catch (error) {
    await end(one, "failed");
    throw error;
  }
}

// --- Who speaks -------------------------------------------------------------------

function plugIn(one: TLive, who: "ai" | string) {
  unplug(one);
  one.mouth.clear();
  if (who !== "ai") giveBack(one);
  if (who === "ai") {
    one.mouth.most = Number.POSITIVE_INFINITY;
    const ai = one.ready ?? newAi();
    one.ready = null;
    one.talker = ai;
    for (const pcm of ai.sound.splice(0)) one.mouth.add(pcm);
    one.call.lines.push(...ai.lines.splice(0));
  } else {
    one.mouth.most = LATE_MS;
    one.talker = {
      kind: "person",
      userId: who,
      play: null,
      hangUp: null,
      gone: null,
    };
    leaveUnlessBack(one, one.talker);
  }
}

function unplug(one: TLive) {
  const { talker } = one;
  one.talker = null;
  if (talker?.kind === "ai" && talker.leaving) clearTimeout(talker.leaving);
  if (talker?.kind === "ai") talker.voice?.close();
  else if (talker) {
    if (talker.gone) clearTimeout(talker.gone);
    talker.hangUp?.();
  }
}

/** Somebody was quicker: the AI is not needed. */
function giveBack(one: TLive) {
  one.ready?.voice?.close();
  one.ready = null;
}

/** Nobody at the other end: the customer is not left with silence. */
function leaveUnlessBack(one: TLive, talker: TTalker & { kind: "person" }) {
  talker.gone = setTimeout(() => {
    if (one.talker === talker && !talker.play) {
      void end(one, one.call.answeredAt ? "answered" : "missed");
    }
  }, RETURN_MS);
}

Realtime.whenSpeaking((id, userId, play, close) => {
  const one = live.get(id);
  const talker = one?.talker;
  if (!one || talker?.kind !== "person" || talker.userId !== userId) {
    return null;
  }
  // Another tab of theirs, or this one again after a hiccup.
  talker.hangUp?.();
  if (talker.gone) clearTimeout(talker.gone);
  talker.gone = null;
  talker.play = play;
  talker.hangUp = close;
  return {
    heard: (frame) => {
      if (one.talker === talker && frame.byteLength === CALL_FRAME * 2) {
        one.mouth.add(samplesOf(frame));
      }
    },
    closed: () => {
      if (one.talker !== talker || talker.hangUp !== close) return;
      talker.play = null;
      talker.hangUp = null;
      leaveUnlessBack(one, talker);
    },
  };
});

// Tools of a call, on top of the shop's own.
/** For a shop that knows more than fits. */
const SEARCH: TTool = {
  type: "function",
  function: {
    name: "search_knowledge",
    description:
      "Looks up what the shop knows: products, prices, policies, opening hours. Ask in a few words.",
    parameters: {
      type: "object",
      properties: { question: { type: "string" } },
      required: ["question"],
    },
  },
};
const msOf = (sound: Int16Array[]) =>
  (sound.reduce((sum, { length }) => sum + length, 0) / CALL_RATE) * 1000;

const HANG_UP: TTool = {
  type: "function",
  function: {
    name: Voice.HANG_UP,
    description:
      "Ends the call. Call it together with your goodbye, once they are done.",
    parameters: { type: "object", properties: {} },
  },
};

/** Tells the AI who it speaks for and to, and lets it begin. */
async function brief(one: TLive, talker: TAiTalker): Promise<void> {
  const { call } = one;
  talker.isBriefed = true;
  /** On the line, or about to be. */
  const isOn = () => one.talker === talker;
  const isWanted = () => isOn() || one.ready === talker;
  const giveUp = async (reason: string) => {
    log.error("The AI could not speak on a call", { reason });
    if (!isWanted()) return;
    // It is told once more when it picks up.
    if (!isOn()) {
      one.ready = null;
      return;
    }
    // The line is not left open, whatever comes of telling the team.
    await end(one, "answered");
    try {
      const conversation = await ConversationRepository.findForSending(
        call.conversationId
      );
      if (conversation) {
        await escalate(
          conversation,
          `The AI could not speak on a call: ${reason}`
        );
      }
    } catch (error) {
      log.error("The team was not told of a call", { error });
    }
  };
  try {
    const conversation = await ConversationRepository.findForSending(
      call.conversationId
    );
    if (!conversation) return;
    const settings = await settingsFor(conversation);
    const speaker = await Providers.speaking(settings.model);
    if (!speaker) return giveUp(Providers.NO_VOICE);
    const messages = await ConversationRepository.recentMessages(
      conversation.id,
      HISTORY,
      conversation.aiSince
    );
    const history = messages
      .filter((message) => message.id !== call.id && !message.isDeleted)
      .map((message) => {
        const text = textOf(message).trim().slice(0, 400);
        return (
          text && `${message.sender === "USER" ? "Customer" : "Shop"}: ${text}`
        );
      })
      .filter(Boolean)
      .join("\n");
    const memories = settings.remembers
      ? await Memory.of(personOf(conversation), { inGroup: false })
      : [];
    // Turned off, there is nothing to know and nothing to look up.
    const knowledge = settings.rag
      ? await KnowledgeIndexer.everything(BY_HEART, isSample(conversation.id))
      : "";
    const own = OwnTools.offered(settings.own, {
      isDraft: false,
      isGroup: conversation.contact.isGroup,
    });
    const mcp = McpServers.offered(settings.mcp, {
      isDraft: false,
      isGroup: conversation.contact.isGroup,
      own,
    });
    const tools = [
      ...settings.tools,
      ...own.map(OwnTools.asTool),
      ...mcp.map(McpServers.asTool),
      ...(knowledge === null ? [SEARCH] : []),
      HANG_UP,
    ];
    const { how } = speaker;
    const spoken = languagesOf(how, {
      agent:
        settings.persona.language === CRM_AI_LANGUAGE_AUTO
          ? null
          : settings.persona.language,
      phone: conversation.contact.noWhatsapp,
    });
    const isTheirs = call.direction === "in";
    const context: TToolContext = {
      platform: "WHATSAPP",
      phone: conversation.contact.noWhatsapp,
      contactId: conversation.contactId,
      assignedTo: conversation.assignedTo,
      escalation: null,
      offered: new Set(tools.map((tool) => tool.function.name)),
      used: new Set(),
      own,
      mcp,
      // The call goes on; each of them has little time as it is.
      until: Number.POSITIVE_INFINITY,
      usedOwn: new Set(),
      found: null,
      chat: OwnTools.chatOf(conversation, { isCall: true }),
    };
    const voice = await Voice.open(
      speaker,
      {
        instructions: buildCallPrompt({
          persona: settings.persona,
          customerName: conversation.contact.name || null,
          toolNames: tools.map((tool) => tool.function.name),
          ownTools: [...own, ...McpServers.linesOf(mcp)],
          memories: memories.map(({ fact }) => fact),
          about: isTheirs ? null : (one.about ?? ""),
          language: spoken.language,
          isOnly: spoken.hears.length === 1,
          hasCues: Voice.hasCues(speaker),
          knowledge,
          history,
          now: new Date(),
        }),
        opening: isTheirs
          ? "The call has just been picked up. Greet the caller and ask how you can help."
          : "They have just picked up. Greet them, say who you are and why you call.",
        ...(isTheirs && how.greeting ? { greeting: how.greeting } : {}),
        ...spoken,
        phrases: phrasesIn(spoken.language),
        tools,
      },
      {
        speak: (pcm) => {
          if (isOn()) one.mouth.add(pcm);
          else talker.sound.push(pcm);
        },
        interrupted: () => {
          const pending = isOn() ? one.mouth.pending : msOf(talker.sound);
          if (isOn()) one.mouth.clear();
          else talker.sound = [];
          return pending;
        },
        left: () => (isOn() ? one.mouth.pending : msOf(talker.sound)),
        hold: (isHeld) => {
          if (isOn()) one.mouth.isHeld = isHeld;
        },
        said: (line) => {
          const text = line.text.trim().slice(0, 2000);
          const lines = isOn() ? call.lines : talker.lines;
          if (!text || lines.length >= MAX_LINES) return;
          lines.push({ ...line, text });
          if (isOn()) tell(one);
        },
        stay: () => {
          if (talker.leaving) clearTimeout(talker.leaving);
          talker.leaving = null;
        },
        run: async (name, args) => {
          if (name === Voice.HANG_UP) {
            // What it is still saying is heard to the end.
            talker.leaving = after(one, one.mouth.pending + GOODBYE_MS, () => {
              if (isOn()) void end(one, "answered");
            });
            return JSON.stringify({ done: true });
          }
          if (name === "search_knowledge") {
            return lookUp(args, settings, isSample(conversation.id));
          }
          try {
            const answer = await runTool(name, args, context);
            if (context.escalation) {
              const { reason } = context.escalation;
              context.escalation = null;
              await escalate(conversation, reason);
            }
            return answer;
          } catch (error) {
            log.error("A tool failed on a call", { tool: name, error });
            return JSON.stringify({ error: "It did not work" });
          }
        },
        lost: (reason) => void giveUp(reason),
        timed: ({ think, speak }) => one.waits.push([think, speak]),
      }
    );
    // Taken over, or over, while it was being told.
    if (!isWanted()) return voice.close();
    talker.voice = voice;
    for (const frame of talker.early.splice(0)) voice.hear(frame);
  } catch (error) {
    await giveUp(error instanceof Error ? error.message : "Unknown error");
  }
}

/**
 * A minute on the phone is paid for like an answer in a chat, and counts as one. Who
 * goes on for half an hour is somebody for the team.
 */
function countMinutes(one: TLive, talker: TAiTalker, minutes = 0) {
  if (one.talker !== talker || one.call.outcome) return;
  if (minutes === 0 && talker.isCounted) return;
  talker.isCounted = true;
  if (minutes < AI_CALL_MINUTES) {
    AiSpent.note({ conversationId: one.call.conversationId });
    after(one, 60_000, () => countMinutes(one, talker, minutes + 1));
    return;
  }
  log.warn("The AI ended a call that went on for too long", { minutes });
  void end(one, "answered");
}

async function lookUp(
  args: string,
  { ragTopK, ragMinScore }: { ragTopK: number; ragMinScore: number },
  withSample: boolean
): Promise<string> {
  try {
    const { question } = JSON.parse(args) as { question?: unknown };
    const { hits } = await KnowledgeIndexer.search(String(question ?? ""), {
      topK: ragTopK,
      minScore: ragMinScore,
      withSample,
    });
    return JSON.stringify({
      found: hits.map(({ title, content }) => ({
        title,
        content: content.slice(0, 1500),
      })),
    });
  } catch {
    return JSON.stringify({ error: "The lookup failed" });
  }
}

// --- Ending -------------------------------------------------------------------------

async function end(one: TLive, outcome: TCallOutcome): Promise<void> {
  const { call } = one;
  if (call.outcome) return;
  call.outcome = outcome;
  call.state = "ended";
  const kept = record(one);
  live.delete(call.id);
  for (const timer of one.timers) clearTimeout(timer);
  one.mouth.stop();
  unplug(one);
  giveBack(one);
  void one.line?.hangUp();
  tell(one);
  if (call.answeredAt) {
    log.info("A call is over", { seconds: kept.seconds, ...one.sound });
  }
  if (one.waits.length > 0) {
    const usual = (part: 0 | 1) => {
      const all = one.waits.map((wait) => wait[part]).toSorted((a, b) => a - b);
      return Math.round(all[all.length >> 1] ?? 0);
    };
    log.info("The AI was on a call", {
      answers: one.waits.length,
      thinkMs: usual(0),
      speakMs: usual(1),
    });
  }
  try {
    const message = await ConversationRepository.updateMessage(call.id, {
      native: kept,
    });
    Realtime.publish(call.platform, "message_updated", {
      conversationId: call.conversationId,
      messageId: call.id,
      updates: { native: message.native },
    });
    Webhooks.tell(
      "call.ended",
      call.by === "ai"
        ? Events.AI
        : call.by
          ? { by: "team", userId: call.by.userId }
          : { by: "customer" },
      async () => {
        const by = call.by && call.by !== "ai" ? call.by.userId : null;
        const told = await Shapes.call(call.id, by);
        return told && { call: told };
      }
    );
    // A call nobody took is something waiting, like a message.
    if (call.direction === "in" && outcome === "missed") {
      const updated = await ConversationRepository.update(call.conversationId, {
        unreadCount: { increment: 1 },
      });
      Realtime.publish(call.platform, "conversation_updated", {
        conversationId: call.conversationId,
        status: updated.status,
        unreadCount: updated.unreadCount,
      });
      await Automations.onMissedCall(updated);
    }
  } catch (error) {
    log.error("A call was not written down", { error });
  }
}

/** The platform says it is over, or that another phone took it. */
export async function isOver(external: string, by?: "elsewhere" | "declined") {
  const one = byExternal(external);
  if (!one) return;
  await end(one, by ?? (one.call.answeredAt ? "answered" : "missed"));
}

/** Meta: they picked up a call of ours, and this is how to reach them. */
export async function isPickedUp(external: string, sdp: string) {
  const one = byExternal(external);
  if (!one?.pickedUp) return;
  await one.pickedUp(sdp);
}
export const isAnswered = (external: string) => {
  const one = byExternal(external);
  if (one) handlers(one).answered();
};

/** At start: calls that were cut off when the server went down ended there. */
export async function tidy(): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "CrmMessage" SET "native" = jsonb_set("native", '{outcome}', '"failed"')
    WHERE "native"->>'type' = 'call' AND "native"->>'outcome' IS NULL`;
}

export async function stopAll(): Promise<void> {
  await Promise.all([...live.values()].map((one) => end(one, "answered")));
}

// --- For the team -------------------------------------------------------------------

const NO_CALL = () => fail("This call is over", 404);

Sight.whenAskedOfCalls((id) => live.get(id)?.call.conversationId ?? null);

export async function now(): Promise<Result<TCall[]>> {
  const calls = [...live.values()]
    .filter((one) => !one.isQuiet)
    .map(({ call }) => call);
  const seen = await Sight.seenOf(calls.map((call) => call.conversationId));
  return ok(calls.filter((call) => seen.has(call.conversationId)));
}

export async function answer(
  id: string,
  userId: string
): Promise<Result<TCall>> {
  const one = live.get(id);
  if (!one || one.isQuiet) return NO_CALL();
  if (one.call.state !== "ringing" || one.call.by || !one.ringing) {
    return fail("Someone else picked up", 409);
  }
  try {
    await answerAs(one, userId);
    await assign(one, userId);
    return ok(one.call);
  } catch (error) {
    return fail(`It could not be answered: ${Outbound.failure(error)}`, 422);
  }
}

/** From the AI, or from a colleague who hands it over. */
export async function take(id: string, userId: string): Promise<Result<TCall>> {
  const one = live.get(id);
  if (!one || one.isQuiet) return NO_CALL();
  if (one.call.state === "ringing" && one.call.direction === "in") {
    return answer(id, userId);
  }
  one.call.by = { userId };
  plugIn(one, userId);
  tell(one);
  await assign(one, userId);
  return ok(one.call);
}

async function assign({ call }: TLive, userId: string) {
  const updated = await ConversationRepository.update(call.conversationId, {
    status: "AGENT_HANDLED",
    assignedTo: userId,
  });
  Realtime.publish(call.platform, "conversation_updated", {
    conversationId: call.conversationId,
    status: updated.status,
    assignedTo: updated.assignedTo,
  });
}

export async function hangUp(id: string): Promise<Result<null>> {
  const one = live.get(id);
  if (!one || one.isQuiet) return NO_CALL();
  const isRinging = one.call.state === "ringing";
  if (isRinging && one.ringing) {
    await one.ringing.decline().catch(() => undefined);
    await end(one, "declined");
  } else await end(one, one.call.answeredAt ? "answered" : "missed");
  return ok(null);
}

// --- Calling them ---------------------------------------------------------------------

const cannot = (reason: string): TCallReadiness => ({
  canCall: false,
  canAi: false,
  reason,
  asks: false,
});

const recipientOf = ({ contact, externalId }: TConversationForSending) => ({
  phone: contact.noWhatsapp,
  userId: /^\d+$/.test(externalId) ? contact.waUserId : externalId,
});

export async function readiness(
  conversationId: string
): Promise<Result<TCallReadiness>> {
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (!conversation) return fail("Conversation not found", 404);
  return ok(await mayCall(conversation));
}

async function mayCall(
  conversation: TConversationForSending
): Promise<TCallReadiness> {
  const { channel, contact, platform } = conversation;
  if (platform !== "WHATSAPP" || contact.isGroup) {
    return cannot("Only someone on WhatsApp can be called");
  }
  if (isSample(conversation.id)) return cannot("This is a made-up chat");
  const trouble = whyNot(channel);
  if (trouble) return cannot(trouble);
  if (channel.calls === "OFF") {
    return cannot("Calls are off for this number. The owner turns them on.");
  }
  const canAi = (await Providers.speaking()) !== null;
  if (isViaPhone(channel)) {
    if (!contact.noWhatsapp) return cannot("WhatsApp hides their number");
    return { canCall: true, canAi, reason: null, asks: false };
  }
  try {
    const { isAllowed, canAsk } = await MetaCalls.mayCall(
      channel.externalChannelId,
      recipientOf(conversation)
    );
    if (isAllowed) return { canCall: true, canAi, reason: null, asks: false };
    return {
      canCall: false,
      canAi,
      reason: canAsk
        ? "WhatsApp wants them to agree first"
        : "They were asked already. WhatsApp lets you ask once a day.",
      asks: canAsk,
    };
  } catch (error) {
    return cannot(Outbound.failure(error));
  }
}

export async function start(
  conversationId: string,
  { by, about }: { by: "me" | "ai"; about?: string },
  userId: string
): Promise<Result<TCall>> {
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (!conversation) return fail("Conversation not found", 404);
  const { channel, contact } = conversation;
  const isTaken = [...live.values()].some(
    ({ call }) => call.channelId === channel.id && isViaPhone(channel)
  );
  if (isTaken) return fail("This number is on a call already", 409);
  const ready = await mayCall(conversation);
  if (!ready.canCall) return fail(ready.reason ?? "This is not possible", 422);
  if (by === "ai" && !ready.canAi) return fail(Providers.NO_VOICE, 422);

  const one = await begin({
    conversation,
    contact,
    channel,
    direction: "out",
    external: null,
    userId,
    about,
  });
  one.call.by = by === "ai" ? "ai" : { userId };
  plugIn(one, by === "ai" ? "ai" : userId);
  // Its first words are ready when they pick up.
  if (one.talker?.kind === "ai") void brief(one, one.talker);
  tell(one);
  try {
    if (isViaPhone(channel)) {
      const { id, line } = await WebCalls.place(
        channel.externalChannelId,
        contact.noWhatsapp as string,
        handlers(one)
      );
      Object.assign(one, { external: id, line });
    } else {
      const { id, line, pickedUp } = await MetaCalls.place(
        channel.externalChannelId,
        recipientOf(conversation),
        handlers(one)
      );
      Object.assign(one, { external: id, line, pickedUp });
    }
    // Hung up before it rang.
    if (one.call.outcome) void one.line?.hangUp();
    if (one.external) {
      await ConversationRepository.updateMessage(one.call.id, {
        externalMessageId: `call:${one.external}`,
      });
    }
    await ConversationRepository.update(conversationId, {
      lastMessageAt: new Date(),
    });
    return ok(one.call);
  } catch (error) {
    await end(one, "failed");
    return fail(`They were not called: ${Outbound.failure(error)}`, 422);
  }
}

/** Sends WhatsApp's own question whether we may call. */
export async function askFirst(
  conversationId: string,
  userId: string
): Promise<Result<null>> {
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (!conversation) return fail("Conversation not found", 404);
  const ready = await mayCall(conversation);
  if (ready.canCall) return ok(null);
  if (!ready.asks) return fail(ready.reason ?? "This is not possible", 422);
  const { channel } = conversation;
  try {
    const externalMessageId = await MetaCalls.askToCall(
      channel.externalChannelId,
      recipientOf(conversation),
      `May ${channel.name} call you here?`
    );
    const message = await ConversationRepository.createMessage({
      conversationId,
      sender: "AGENT",
      senderUserId: userId,
      content: "",
      native: { type: "may-call", answer: null, until: null },
      externalMessageId,
      deliveryStatus: "SENT",
    });
    Realtime.publish(conversation.platform, "message_sent", {
      conversationId,
      message,
    });
    return ok(null);
  } catch (error) {
    return fail(`They were not asked: ${Outbound.failure(error)}`, 422);
  }
}

/** The ones there were, newest first. */
export async function history(
  page: number,
  rows: number,
  channelType?: string
) {
  const where = {
    native: { path: ["type"], equals: "call" },
    conversation: {
      ...Sight.ofChats(),
      ...(channelType ? { platform: channelType as CrmPlatform } : {}),
    },
  };
  const [entries, totalData] = await Promise.all([
    prisma.crmMessage.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * rows,
      take: rows,
      select: {
        ...MESSAGE_SELECT,
        conversation: {
          select: {
            id: true,
            platform: true,
            channelId: true,
            contact: { select: { id: true, name: true, avatarUrl: true } },
          },
        },
      },
    }),
    prisma.crmMessage.count({ where }),
  ]);
  return ok({
    entries,
    totalData,
    totalPage: Math.max(1, Math.ceil(totalData / rows)),
  });
}

// --- Switching it on -------------------------------------------------------------------

/** The engine answers for the phone only while someone here wants to. */
export async function listen(): Promise<void> {
  const channels = await Promise.all(
    accountsOf("whatsapp-web").map(({ account }) =>
      ChannelRepository.findByExternalId(`web:${account}`)
    )
  );
  await listenForCalls(
    WebCalls.canCall() &&
      channels.some((channel) => channel && channel.calls !== "OFF")
  );
}

/** Before it is kept: whether this account can do what was chosen. */
export async function canSwitch(
  channel: { type: CrmPlatform; externalChannelId: string; calls: string },
  mode: "OFF" | "TEAM" | "AI"
): Promise<string | null> {
  if (channel.type !== "WHATSAPP") return "Only WhatsApp has calls";
  if (mode === "AI" && !(await Providers.speaking())) return Providers.NO_VOICE;
  if (isViaPhone(channel)) {
    return mode === "OFF" || WebCalls.canCall()
      ? null
      : "The WhatsApp engine on this server was built without calls";
  }
  // Going from the team to the AI changes nothing for Meta.
  if ((channel.calls === "OFF") === (mode === "OFF")) return null;
  try {
    await MetaCalls.setCalling(channel.externalChannelId, mode !== "OFF");
    // A number from before there were calls is not told of any yet.
    if (mode !== "OFF") {
      await Connections.deliverHere(`whatsapp:${channel.externalChannelId}`);
    }
    return null;
  } catch (error) {
    return `Meta says: ${Outbound.failure(error)}`;
  }
}
