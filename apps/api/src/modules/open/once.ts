import { createHash } from "node:crypto";
import { log } from "$pkg/logger";
import { isUniqueViolation, prisma } from "$pkg/prisma";

/**
 * A request that is sent again because its answer got lost: with the same
 * Idempotency-Key it is answered as it was, and nothing happens a second time.
 */

const KEPT_MS = 24 * 60 * 60_000;
/** Longer than anything takes: whatever began it was cut off. */
const LOST_MS = 2 * 60_000;

type TAnswer = { status: number; data: unknown };
type TBegun =
  | { isKnown: true; answer: TAnswer | null }
  | {
      isKnown: false;
      end: (answer: TAnswer) => Promise<void>;
      forget: () => Promise<void>;
    };

export async function begin(keyId: string, mark: string): Promise<TBegun> {
  const id = `${keyId}:${createHash("sha256").update(mark).digest("base64url")}`;
  const where = { id };
  const now = Date.now();
  await prisma.apiOnce.deleteMany({
    where: {
      ...where,
      OR: [
        { at: { lt: new Date(now - KEPT_MS) } },
        { status: null, at: { lt: new Date(now - LOST_MS) } },
      ],
    },
  });
  try {
    await prisma.apiOnce.create({ data: { id } });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const row = await prisma.apiOnce.findUnique({ where });
    return {
      isKnown: true,
      answer: row?.status ? { status: row.status, data: row.answer } : null,
    };
  }
  return {
    isKnown: false,
    async end({ status, data }) {
      await prisma.apiOnce.updateMany({
        where,
        data: { status, answer: data as object },
      });
    },
    async forget() {
      await prisma.apiOnce.deleteMany({ where });
    },
  };
}

let timer: ReturnType<typeof setInterval> | null = null;
export const prune = (now = Date.now()) =>
  prisma.apiOnce.deleteMany({ where: { at: { lt: new Date(now - KEPT_MS) } } });
export function schedule() {
  timer = setInterval(
    () =>
      void prune().catch((error) =>
        log.error("Old answers were not cleared", { error })
      ),
    60 * 60_000
  );
  timer.unref();
}
export function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}
