import {
  SCAN_REASONS,
  type TChangeChecks,
  type TChecks,
  type TScan,
} from "@palaloe/contracts";
import { Prisma } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { RULES } from "$pkg/scan";
import { scanApart } from "$pkg/scan/apart";
import * as ConversationRepository from "./conversation.repository";
import * as Conversations from "./conversation.service";
import * as Detectors from "./detectors.service";
import * as Realtime from "./realtime";

/**
 * Files customers send. Each is looked at as it comes in, and what turns out to be
 * dangerous is not handed to anyone on the team. One that was not looked at yet
 * is, before it is opened.
 */

/** What is read of one: larger than any chat app lets a document be, nearly. */
const MOST_BYTES = 48 * 1024 * 1024;
/** Of a larger one: its first bytes say what it is. */
const BEGINNING = 64 * 1024;
const MOST_MS = 60_000;
/** Each is in memory while it is looked at. */
const MOST_AT_ONCE = 2;

type TFile = {
  sender: string;
  mediaUrl: string | null;
  mediaType: string | null;
  mediaFilename: string | null;
};

/**
 * One a customer sent under a name, or as a document. A photo or a voice message is
 * shown by the app and runs nothing.
 */
export const isCustomers = (message: TFile): boolean =>
  message.sender === "USER" &&
  message.mediaUrl !== null &&
  (message.mediaType === "document" || message.mediaFilename !== null);

// --- On or off ----------------------------------------------------------------------

const ID = "own";
const FINE: TScan = { verdict: "clean" };

async function checks(): Promise<TChecks> {
  const row = await prisma.malwareCheck.findUnique({ where: { id: ID } });
  return {
    files: row?.isOn ?? true,
    links: row?.links ?? true,
    asksAboutLinks: await Detectors.asksAboutLinks(),
  };
}
const isOn = async () => (await checks()).files;

/** Links are looked at where they are shown (contracts, links.ts). */
export const settings = async (): Promise<Result<TChecks>> =>
  ok(await checks());

/**
 * Off, nothing is looked at and nothing is held back, so what was found is
 * forgotten. On again, a file from before is looked at when someone opens it.
 */
export async function change({
  files,
  links,
}: TChangeChecks): Promise<Result<TChecks>> {
  const data = { isOn: files, links };
  await prisma.malwareCheck.upsert({
    where: { id: ID },
    create: { id: ID, ...data },
    update: data,
  });
  if (files === false) {
    await prisma.crmMessage.updateMany({
      where: { scan: { not: Prisma.DbNull } },
      data: { scan: Prisma.DbNull },
    });
  }
  if (files !== undefined) {
    await Activity.note(files ? "malware_check_on" : "malware_check_off");
  }
  if (links !== undefined) {
    await Activity.note(links ? "link_check_on" : "link_check_off");
  }
  return ok(await checks());
}

// --- Looking ------------------------------------------------------------------------

const looking = new Map<string, Promise<Result<TScan>>>();

/** What a file is. Once at a time: it can come in while someone presses it. */
export function look(messageId: string): Promise<Result<TScan>> {
  const known = looking.get(messageId);
  if (known) return known;
  const run = find(messageId)
    .catch((error) => {
      log.warn("A file could not be looked at", { messageId, error });
      return fail("This file couldn't be checked. Try again.", 422);
    })
    .finally(() => looking.delete(messageId));
  looking.set(messageId, run);
  return run;
}

/** The file itself, unless it is dangerous. */
export async function open(
  messageId: string
): ReturnType<typeof Conversations.media> {
  const message = await ConversationRepository.findMessage(messageId);
  if (message && isCustomers(message)) {
    const found = await look(messageId);
    if (!found.ok) return found;
    const { verdict, reason } = found.data;
    if (verdict === "dangerous") {
      const why = reason ? `: ${SCAN_REASONS[reason].toLowerCase()}` : "";
      return fail(`This file is blocked${why}`, 403);
    }
  }
  return Conversations.media(messageId);
}

/** What an invoice or a payslip may well have. */
const FINE_TO_SEND: ReadonlySet<TScan["reason"]> = new Set(["locked"]);

/**
 * Whether one that did not come from a customer may go out to them: a file a tool of
 * the AI's came up with, which can be anyone's. A doubt is enough not to.
 */
export async function isSafe(
  bytes: Uint8Array,
  about: { name: string; mimeType: string }
): Promise<boolean> {
  if (!(await isOn())) return true;
  await room();
  try {
    const found = await scanApart(bytes, { ...about, isAll: true });
    if (found.verdict !== "clean" && !FINE_TO_SEND.has(found.reason)) {
      return false;
    }
    return (await Detectors.lookAtFile(bytes))?.verdict !== "dangerous";
  } finally {
    free();
  }
}

async function find(messageId: string): Promise<Result<TScan>> {
  const message = await ConversationRepository.findMessage(messageId);
  if (!message || !isCustomers(message)) {
    return fail("This message has no file", 404);
  }
  if (!(await isOn())) return ok(FINE);
  // One from before the scanner knew more is looked at again.
  const before = message.scan as TScan | null;
  if (before?.rules === RULES) return ok(before);
  const name = message.mediaFilename ?? "";
  await room();
  let found: TScan;
  try {
    const file = await Conversations.media(messageId);
    if (!file.ok) return file;
    const { body, size, mimeType } = file.data;
    const { bytes, isAll } = await read(body, size);
    found = await scanApart(bytes, { name, mimeType, isAll });
    // Whoever has a list may know it, and never says that it is safe.
    if (isAll && found.verdict !== "dangerous") {
      const known = await Detectors.lookAtFile(bytes);
      if (known && (known.verdict === "dangerous" || !found.reason)) {
        found = known;
      }
    }
  } finally {
    free();
  }
  // Turned off while it was read.
  if (!(await isOn())) return ok(FINE);
  if (found.reason === "locked" && (await hasKeyBeside(message))) {
    found = { ...found, reason: "key" };
  }
  found = { ...found, rules: RULES };
  await keep(message, found);
  return ok(found);
}

const BESIDE_MS = 10 * 60_000;
const KEY =
  /\b(password|passwd|pass|pwd|pw|kata sandi|sandi|kunci|pin)\b[^\p{L}\p{N}]{0,5}\S/iu;
/**
 * The password in the message next to it: then it is locked for nobody but whoever
 * would look into it on the way.
 */
async function hasKeyBeside({
  conversationId,
  createdAt,
  content,
}: {
  conversationId: string;
  createdAt: Date;
  content: string;
}): Promise<boolean> {
  const near = await prisma.crmMessage.findMany({
    where: {
      conversationId,
      sender: "USER",
      createdAt: {
        gte: new Date(createdAt.getTime() - BESIDE_MS),
        lte: new Date(createdAt.getTime() + BESIDE_MS),
      },
    },
    select: { content: true },
    take: 20,
  });
  return [content, ...near.map((one) => one.content)].some((text) =>
    KEY.test(text)
  );
}

async function keep(
  { id, conversationId }: { id: string; conversationId: string },
  found: TScan
) {
  await ConversationRepository.updateMessage(id, { scan: found });
  if (found.verdict === "dangerous") {
    log.warn("A file was blocked", { messageId: id, reason: found.reason });
  }
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (!conversation) return;
  Realtime.publish(conversation.platform, "message_updated", {
    conversationId,
    messageId: id,
    updates: { scan: found },
  });
}

/** All of it, or the beginning of one that is too large. */
async function read(
  body: ReadableStream<Uint8Array> | null,
  size: number | null
): Promise<{ bytes: Uint8Array; isAll: boolean }> {
  if (!body) throw new Error("There is no file");
  const most = size !== null && size > MOST_BYTES ? BEGINNING : MOST_BYTES;
  const reader = body.getReader();
  const pieces: Uint8Array[] = [];
  let have = 0;
  let isLate = false;
  const late = setTimeout(() => {
    isLate = true;
    void reader.cancel().catch(() => undefined);
  }, MOST_MS);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (isLate) throw new Error("The file took too long");
      if (done) break;
      pieces.push(value);
      have += value.byteLength;
      if (have > most) {
        void reader.cancel().catch(() => undefined);
        return { bytes: Buffer.concat(pieces), isAll: false };
      }
    }
  } finally {
    clearTimeout(late);
  }
  return { bytes: Buffer.concat(pieces), isAll: true };
}

let taken = 0;
const waiting: (() => void)[] = [];

async function room() {
  if (taken < MOST_AT_ONCE) taken++;
  else await new Promise<void>((resolve) => waiting.push(resolve));
}

/** The place goes to who waited longest. */
function free() {
  const next = waiting.shift();
  if (next) next();
  else taken--;
}
