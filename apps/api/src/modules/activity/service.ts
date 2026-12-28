import {
  ACTIVITIES,
  type activityQuerySchema,
  type TActivity,
  type TActivityKind,
  type TActivityPage,
} from "@palaloe/contracts";
import type { z } from "zod";
import { deviceOf } from "$lib/device";
import { nextId } from "$lib/id";
import { ok, type Result } from "$lib/result";
import { log, requestContext } from "$pkg/logger";
import { prisma } from "$pkg/prisma";

/**
 * Who did what, for the owner to look back at. Written by the services as they do
 * it, with who asked taken from the request. There is no way to change or delete an
 * entry: they go by themselves after a year.
 */

const KEPT_MS = 365 * 24 * 60 * 60_000;
const PAGE = 50;

type TNote = {
  /** The one it was done to, by name. */
  about?: string | null;
  note?: string | null;
  /** Who did it, where nobody is signed in yet. Null: the server itself. */
  who?: { id: string; name: string } | null;
};

/** Writes one down. What was done is done: this failing does not undo it. */
export async function note(
  kind: TActivityKind,
  { about, note: words, who }: TNote = {}
): Promise<void> {
  const context = requestContext.getStore();
  const via = context?.via && {
    id: undefined,
    name: `${context.via.name} (API)`,
  };
  const by = who === undefined ? (context?.who ?? via) : who;
  try {
    await prisma.activity.create({
      data: {
        id: nextId(),
        kind,
        userId: by?.id,
        name: by?.name,
        about: about?.slice(0, 200),
        note: words?.slice(0, 200),
        device: deviceOf(context?.userAgent).name,
        address: context?.address,
      },
    });
  } catch (error) {
    log.error("What someone did was not written down", { kind, error });
  }
}

/** Writes it down when it came off, and hands the result on. */
export async function noted<T>(
  result: Result<T>,
  kind: TActivityKind,
  tell: (data: T) => TNote = () => ({})
): Promise<Result<T>> {
  if (result.ok) await note(kind, tell(result.data));
  return result;
}

const isKind = (kind: string): kind is TActivityKind => kind in ACTIVITIES;

export async function list({
  group,
  who,
  before,
}: z.output<typeof activityQuerySchema>): Promise<Result<TActivityPage>> {
  const kinds = (Object.keys(ACTIVITIES) as TActivityKind[]).filter(
    (kind) => !group || ACTIVITIES[kind] === group
  );
  // Ids are made from the time, so they are in its order.
  const rows = await prisma.activity.findMany({
    where: {
      kind: { in: kinds },
      ...(who ? { userId: who } : {}),
      ...(before ? { id: { lt: before } } : {}),
    },
    orderBy: { id: "desc" },
    take: PAGE + 1,
  });
  const entries = rows
    .slice(0, PAGE)
    .flatMap(({ id, at, kind, userId, name, ...rest }): TActivity[] =>
      isKind(kind)
        ? [
            {
              id,
              at: at.toISOString(),
              kind,
              who: name === null ? null : { id: userId, name },
              about: rest.about,
              note: rest.note,
              device: rest.device,
              address: rest.address,
            },
          ]
        : []
    );
  return ok({
    entries,
    next: rows.length > PAGE ? (entries.at(-1)?.id ?? null) : null,
  });
}

export const prune = (now = Date.now()) =>
  prisma.activity.deleteMany({
    where: { at: { lt: new Date(now - KEPT_MS) } },
  });

let timer: ReturnType<typeof setInterval> | null = null;
export function schedule() {
  const run = () =>
    void prune().catch((error) =>
      log.error("Old activity was not cleared", { error })
    );
  run();
  timer = setInterval(run, 24 * 60 * 60_000);
  timer.unref();
}
export function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}
