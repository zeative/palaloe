import type {
  replyCheckSchema,
  TCrmMessageSource,
  TReplyCheck,
  TServiceTry,
  TWhenSilent,
  tryReplyCheckSchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import type { ReplyCheck } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import * as Shapes from "$modules/open/shapes";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { canKeepSecrets } from "$pkg/secrets";
import * as Service from "$pkg/service";
import * as OwnTools from "./own-tools.service";
import { isObject } from "./read";
import { isSample } from "./sample-id";
import { textOf } from "./text-of";

/**
 * The company's own say on what the AI writes: its service sees every answer before
 * the customer does, and lets it go, changes it, or keeps it back for a person. For
 * whoever may not promise a profit, name a dose, or quote a price that is not final.
 */

const OWN = "own";
const TIMEOUT_MS = 8_000;
/** As much of the chat as says what is being answered. */
const HISTORY = 12;

const view = (row: ReplyCheck): TReplyCheck => ({
  url: row.url,
  hasKey: row.encryptedKey !== null,
  whenSilent: row.whenSilent as TWhenSilent,
  isOn: row.isOn,
  problem: row.problem,
});
const find = () => prisma.replyCheck.findUnique({ where: { id: OWN } });

export async function get(): Promise<Result<TReplyCheck | null>> {
  const row = await find();
  return ok(row && view(row));
}

export async function set({
  key,
  ...data
}: z.output<typeof replyCheckSchema>): Promise<Result<TReplyCheck>> {
  if (!canKeepSecrets()) {
    return fail("Set SECRETS_KEY first: keys are kept encrypted with it", 422);
  }
  const before = await find();
  const next = {
    ...data,
    ...Service.keyChange(key, data.url, before),
    problem: null,
  };
  const row = await prisma.replyCheck.upsert({
    where: { id: OWN },
    create: { id: OWN, ...next },
    update: next,
  });
  await Activity.note("reply_check_set", { about: new URL(row.url).host });
  return ok(view(row));
}

export async function turn(isOn: boolean): Promise<Result<null>> {
  const { count } = await prisma.replyCheck.updateMany({ data: { isOn } });
  if (count === 0) return fail("This is gone already", 404);
  await Activity.note(isOn ? "reply_check_set" : "reply_check_removed");
  return ok(null);
}

export async function remove(): Promise<Result<null>> {
  await prisma.replyCheck.deleteMany();
  await Activity.note("reply_check_removed");
  return ok(null);
}

// --- Looking at one ---------------------------------------------------------------------

type TVerdict = { send: true; text: string } | { send: false; reason: string };

/** What it says about one, or a ServiceError when that is nothing we can go by. */
function read(text: string, reply: string): TVerdict {
  const json = Service.jsonOf(text);
  if (!isObject(json) || typeof json.send !== "boolean") {
    throw new Service.ServiceError(
      'It has to answer {"send": true} or {"send": false}'
    );
  }
  if (!json.send) {
    const reason =
      typeof json.reason === "string" ? json.reason.trim().slice(0, 200) : "";
    return {
      send: false,
      reason: reason
        ? `Held back by the reply check: ${reason}`
        : "Held back by the reply check",
    };
  }
  const changed = typeof json.reply === "string" ? json.reply.trim() : "";
  return { send: true, text: changed || reply };
}

const ask = (to: Service.TTarget, about: Record<string, unknown>) => {
  const id = `req_${ulid()}`;
  const body = { id, type: "reply", at: new Date().toISOString(), ...about };
  return Service.ask(to, {
    id,
    body: JSON.stringify(body),
    timeoutMs: TIMEOUT_MS,
  });
};

export async function look(input: {
  reply: string;
  question: string;
  agent: string;
  sources: TCrmMessageSource[];
  /** What goes out behind it. A link is in the reply itself. */
  files: { name: string; type: string }[];
  contactId: string;
  chat: OwnTools.TToolChat;
  history: {
    sender: "USER" | "AI" | "AGENT";
    content: string;
    transcript?: string | null;
    native?: unknown;
    isDeleted: boolean;
    createdAt: Date;
  }[];
}): Promise<TVerdict> {
  const { reply } = input;
  const row = await find();
  if (!row?.isOn) return { send: true, text: reply };
  let problem: string | null = null;
  try {
    const { text } = await ask(Service.targetOf(row), {
      reply,
      question: input.question,
      agent: input.agent,
      basedOn: input.sources.map((source) =>
        source.type === "knowledge"
          ? {
              type: source.kind === "FAQ" ? "faq" : "document",
              name: source.title,
            }
          : { type: "tool", name: source.name }
      ),
      files: input.files,
      history: input.history
        .filter(({ isDeleted }) => !isDeleted)
        .slice(-HISTORY)
        .map((message) => ({
          from:
            message.sender === "USER"
              ? "customer"
              : message.sender === "AI"
                ? "ai"
                : "team",
          text: textOf(message),
          at: message.createdAt.toISOString(),
        })),
      customer: await Shapes.contact(input.contactId),
      chat: input.chat,
      isTest: isSample(input.contactId),
    });
    return read(text, reply);
  } catch (error) {
    problem = error instanceof Error ? error.message : "It failed";
    log.warn("The reply check did not say anything", { reason: problem });
    return row.whenSilent === "send"
      ? { send: true, text: reply }
      : { send: false, reason: `The reply check gave no answer. ${problem}` };
  } finally {
    if (problem !== row.problem) {
      await prisma.replyCheck
        .updateMany({ data: { problem } })
        .catch(() => undefined);
    }
  }
}

export async function tryOut({
  check,
  reply,
}: z.output<typeof tryReplyCheckSchema>): Promise<Result<TServiceTry>> {
  const row = await find();
  const answer = await OwnTools.tried(
    ask(
      { url: check.url, key: Service.keyFor(check.key, check.url, row) },
      {
        reply,
        question: "",
        agent: "Test",
        basedOn: [],
        history: [],
        ...OwnTools.testCustomer(),
      }
    )
  );
  if (!answer.isFine) return ok(answer);
  try {
    read(answer.answer, reply);
    return ok(answer);
  } catch (error) {
    return ok({
      ...answer,
      isFine: false,
      answer: `${(error as Error).message}\n\n${answer.answer}`,
    });
  }
}
