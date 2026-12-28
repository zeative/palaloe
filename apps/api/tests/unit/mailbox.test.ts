import { afterEach, expect, mock, test } from "bun:test";
import type { TReadUpTo } from "$pkg/mailbox";

/** The reader of a mailbox, with a folder in memory in place of the server. */

const folder = new Map<number, string>();
class ImapFlow {
  usable = true;
  mailbox = { uidValidity: 1n, uidNext: 10 };
  on() {}
  once() {}
  async connect() {}
  close() {
    this.usable = false;
  }
  async idle() {}
  async list() {
    return [];
  }
  async mailboxOpen() {}
  async getMailboxLock() {
    return { release() {} };
  }
  async search({ uid }: { uid?: string }) {
    const from = Number(uid?.split(":")[0] ?? 0);
    return [...folder.keys()].filter((one) => one >= from);
  }
  async fetchOne(uid: number) {
    return { source: Buffer.from(folder.get(uid) ?? ""), flags: new Set() };
  }
}
mock.module("imapflow", () => ({ ImapFlow }));
const Mailbox = await import("$pkg/mailbox");
afterEach(Mailbox.stopWatching);

const keys = {
  address: "toko@shop.test",
  password: "x",
  imap: "imap.test:993",
  smtp: "smtp.test:465",
};

test("the database being away for a while is not its fault", async () => {
  folder.clear();
  folder.set(1, "order");
  let kept: TReadUpTo = {};
  let outages = 5;
  const taken: string[] = [];
  const start = () =>
    new Promise<void>((done) => {
      Mailbox.watch([
        {
          keys,
          reader: () => ({
            resume: async () => structuredClone(kept),
            keep: async (upTo) => {
              if (outages-- > 0) {
                Mailbox.stopWatching();
                done();
                throw new Error("The database is away");
              }
              kept = upTo;
            },
            take: async ({ raw }) => {
              taken.push(Buffer.from(raw).toString());
              done();
            },
            trouble: () => undefined,
          }),
        },
      ]);
    });
  for (let i = 0; i < 6; i++) await start();
  expect(taken).toEqual(["order"]);
});

test("one that brings the server down is passed over in the end", async () => {
  folder.set(1, "first").set(2, "breaks it").set(3, "after it");
  let kept: TReadUpTo = {};
  const tried: string[] = [];
  /** The server starts, reads, and is gone once it comes to the bad one. */
  const start = () =>
    new Promise<void>((done) => {
      Mailbox.watch([
        {
          keys,
          reader: () => ({
            resume: async () => structuredClone(kept),
            keep: async (upTo) => {
              kept = upTo;
            },
            take: async ({ raw }) => {
              const text = Buffer.from(raw).toString();
              tried.push(text);
              if (text === "breaks it") {
                Mailbox.stopWatching();
                done();
                await new Promise(() => undefined);
              }
              if (text === "after it") done();
            },
            trouble: () => undefined,
          }),
        },
      ]);
    });
  for (let i = 0; i < 4; i++) await start();
  expect(tried).toEqual([
    "first",
    "breaks it",
    "breaks it",
    "breaks it",
    "after it",
  ]);
  await Bun.sleep(10);
  expect(kept.inbox).toEqual({ validity: "1", uid: 3 });
});
