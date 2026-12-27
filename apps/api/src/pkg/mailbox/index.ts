import type { ImapFlow } from "imapflow";
import type { TConnectionKeys } from "$pkg/connections";
import { log } from "$pkg/logger";

/**
 * A mailbox customers write to, over the protocols every provider speaks: IMAP
 * to read it, SMTP to answer from it. One connection per mailbox stays open and
 * is told when something arrives (IDLE), so nothing is polled for it.
 *
 * What is written elsewhere, in Gmail's own app say, is found in the folder of
 * sent mail: that one is looked at every few minutes.
 */

export type TMailboxKeys = TConnectionKeys["mailbox"];

/** The password is wrong, or the provider wants another one. */
export class MailboxRefused extends Error {}
export class MailboxError extends Error {}

const SENT_MS = 2 * 60_000;
const RETRY_MS = [5_000, 15_000, 60_000, 5 * 60_000];
/** Whether a password was changed back is worth a look now and then. */
const REFUSED_MS = 60 * 60_000;
/** A connection some router forgot about looks open until someone asks. */
const IDLE_MS = 9 * 60_000;
/** On its first day here, a mailbox brings what came in lately. */
const FIRST_DAYS = 3;
const FIRST_MAX = 50;
const MAX_BYTES = 30 * 1024 * 1024;

const split = (server: string, usual: number) => {
  const [host = "", port] = server.split(":");
  return { host, port: Number(port) || usual };
};

async function open(keys: TMailboxKeys): Promise<ImapFlow> {
  // Neither is loaded by an install without a mailbox.
  const { ImapFlow } = await import("imapflow");
  const { host, port } = split(keys.imap, 993);
  const client = new ImapFlow({
    host,
    port,
    // 143 starts in the clear, and has to upgrade before we sign in.
    secure: port !== 143,
    ...(port === 143 ? { doSTARTTLS: true } : {}),
    servername: host,
    auth: { user: keys.user ?? keys.address, pass: keys.password },
    logger: false,
    maxIdleTime: IDLE_MS,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
  });
  // Whoever is waiting hears of it from the call they made.
  client.on("error", () => undefined);
  try {
    await client.connect();
    return client;
  } catch (error) {
    client.close();
    const { authenticationFailed, responseText } = error as {
      authenticationFailed?: boolean;
      responseText?: string;
    };
    throw authenticationFailed
      ? new MailboxRefused(responseText ?? "Refused")
      : new MailboxError(`${host} did not answer`);
  }
}

/** Signs in and out again: whether the password is right. */
export async function tryReading(keys: TMailboxKeys): Promise<void> {
  const client = await open(keys);
  await client.logout().catch(() => client.close());
}

// --- Sending ------------------------------------------------------------------

export type TOutgoingMail = {
  to: string;
  cc: string[];
  subject: string;
  text: string;
  messageId: string;
  /** The Message-IDs of the thread so far, the one it answers last. */
  references: string[];
  /** Written by nobody: keeps two machines from answering each other. */
  isAutomatic: boolean;
  attachments: { filename: string; content: Uint8Array; contentType: string }[];
};

async function transport(keys: TMailboxKeys) {
  const { createTransport } = await import("nodemailer");
  const { host, port } = split(keys.carrierServer ?? keys.smtp, 465);
  const startsClear = [25, 587, 2525].includes(port);
  return createTransport({
    host,
    port,
    secure: !startsClear,
    requireTLS: startsClear,
    auth: keys.via
      ? { user: keys.carrierUser, pass: keys.carrierKey }
      : { user: keys.user ?? keys.address, pass: keys.password },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
  });
}

/** What the mail server had to say, in the words it used. */
function sendingError(error: unknown): Error {
  const { code, response, message } = error as {
    code?: string;
    response?: string;
    message?: string;
  };
  if (code === "EAUTH") {
    return new MailboxRefused("The mail server refused the password");
  }
  if (["ECONNECTION", "ETIMEDOUT", "EDNS", "ESOCKET"].includes(code ?? "")) {
    return new MailboxError("The mail server did not answer");
  }
  return new MailboxError((response ?? message ?? "It said no").slice(0, 300));
}

/**
 * Whether it takes mail from us. Another service also has to know the address,
 * which it only says when there is a mail: that one goes to the mailbox itself.
 */
export async function trySending(keys: TMailboxKeys): Promise<void> {
  const over = await transport(keys);
  try {
    await over.verify();
    if (keys.via) {
      await over.sendMail({
        from: keys.address,
        to: keys.address,
        subject: "Your answers go out this way now",
        text: `It works: answers from ${keys.address} arrive like this one.`,
        headers: { "Auto-Submitted": "auto-generated" },
      });
    }
  } catch (error) {
    throw sendingError(error);
  } finally {
    over.close();
  }
}

const escaped = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (sign) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[
        sign
      ] as string
  );
/** The same words for programs that show plain text like a telegram. */
const asHtml = (text: string) =>
  `<div style="white-space:pre-wrap;font-family:sans-serif;font-size:14px;line-height:1.5">${escaped(
    text
  ).replace(
    /https?:\/\/[^\s<]+/g,
    (url) => `<a href="${url}">${url}</a>`
  )}</div>`;

export async function send(
  keys: TMailboxKeys,
  mail: TOutgoingMail
): Promise<void> {
  const { default: MailComposer } = await import(
    "nodemailer/lib/mail-composer"
  );
  const raw = await new MailComposer({
    from: { name: keys.name ?? "", address: keys.address },
    to: mail.to,
    cc: mail.cc,
    subject: mail.subject,
    text: mail.text,
    html: asHtml(mail.text),
    messageId: mail.messageId,
    ...(mail.references.length > 0
      ? { inReplyTo: mail.references.at(-1), references: mail.references }
      : {}),
    headers: mail.isAutomatic ? { "Auto-Submitted": "auto-replied" } : {},
    attachments: mail.attachments.map((file) => ({
      ...file,
      content: Buffer.from(file.content),
    })),
  })
    .compile()
    .build();
  const over = await transport(keys);
  try {
    await over.sendMail({
      envelope: { from: keys.address, to: [mail.to, ...mail.cc] },
      raw,
    });
  } catch (error) {
    throw sendingError(error);
  } finally {
    over.close();
  }
  // Gmail files what it sends by itself; elsewhere that is up to us.
  if (keys.via || !keys.smtp.startsWith("smtp.gmail.")) {
    watched.get(keys.address)?.file(raw);
  }
}

// --- Reading ------------------------------------------------------------------

/** How far a folder has been read. IMAP numbers start over with `validity`. */
type TUpTo = { validity: string; uid: number };
export type TReadUpTo = { inbox?: TUpTo; sent?: TUpTo };

export type TArrived = {
  raw: Uint8Array;
  receivedAt: Date;
  isSeen: boolean;
  /** Written by the team, here or in another app. */
  isOurs: boolean;
};

type TReader = {
  /** Where it was left. Asked each time it connects. */
  resume: () => Promise<TReadUpTo>;
  keep: (upTo: TReadUpTo) => Promise<void>;
  take: (mail: TArrived) => Promise<void>;
  /** Null: it works. `isFinal`: it takes another password. */
  trouble: (problem: { message: string; isFinal: boolean } | null) => void;
};

type TWatched = {
  keys: string;
  stop: () => void;
  file: (raw: Buffer) => void;
  seen: (messageId: string) => void;
};
const watched = new Map<string, TWatched>();

/** Reads these mailboxes, and no others, from now on. */
export function watch(
  all: { keys: TMailboxKeys; reader: () => TReader }[]
): void {
  const wanted = new Map(all.map((one) => [one.keys.address, one]));
  for (const [address, { keys, stop }] of watched) {
    const now = wanted.get(address);
    if (now && JSON.stringify(now.keys) === keys) wanted.delete(address);
    else {
      stop();
      watched.delete(address);
    }
  }
  for (const [address, { keys, reader }] of wanted) {
    watched.set(address, follow(keys, reader()));
  }
}

export const stopWatching = () => watch([]);

/** Marks a message as read in the mailbox itself. Best effort. */
export const markSeen = (address: string, messageId: string) =>
  watched.get(address)?.seen(messageId);

function follow(keys: TMailboxKeys, reader: TReader): TWatched {
  let isStopped = false;
  let client: ImapFlow | null = null;
  const timers: Record<
    "connect" | "sent",
    ReturnType<typeof setTimeout> | null
  > = { connect: null, sent: null };
  let failures = 0;
  let sentPath: string | null = null;
  let upTo: TReadUpTo = {};

  const later = (what: keyof typeof timers, ms: number, run: () => void) => {
    clearTimeout(timers[what] ?? undefined);
    timers[what] = setTimeout(run, ms);
    timers[what].unref();
  };

  /** One thing at a time: a connection has one folder open. */
  let line: Promise<unknown> = Promise.resolve();
  let inLine = 0;
  const next = <T>(run: (to: ImapFlow) => Promise<T>) => {
    inLine++;
    const turn = line.then(async () => {
      try {
        if (isStopped || !client?.usable) return;
        await run(client);
      } finally {
        inLine--;
      }
      // Left to itself it only starts listening after a while. The next thing
      // asked of it ends this.
      if (inLine === 0) client?.idle().catch(() => undefined);
    });
    line = turn.catch((error) =>
      log.warn("A mailbox did not do as asked", { error: String(error) })
    );
    return turn;
  };

  async function readNew(to: ImapFlow, which: "inbox" | "sent", path: string) {
    const lock = await to.getMailboxLock(path, { readOnly: which === "sent" });
    try {
      const box = to.mailbox;
      if (!box) return;
      const validity = String(box.uidValidity);
      const before = upTo[which];
      const isKnown = before?.validity === validity;
      let from = isKnown ? before.uid + 1 : box.uidNext;
      if (!isKnown) {
        const since = new Date(Date.now() - FIRST_DAYS * 24 * 60 * 60_000);
        const lately = await to.search({ since }, { uid: true });
        from = (lately || []).slice(-FIRST_MAX)[0] ?? box.uidNext;
      }
      // Asked even when nothing seems new: what the server said as the folder was
      // opened is not brought up to date.
      const uids = (await to.search({ uid: `${from}:*` }, { uid: true })) || [];
      // "n:*" always names the last one, even when that is before n.
      for (const uid of uids.filter((one) => one >= from)) {
        if (isStopped) return;
        const mail = await to.fetchOne(
          uid,
          { source: { maxLength: MAX_BYTES }, flags: true, internalDate: true },
          { uid: true }
        );
        // False: deleted again in the meantime.
        if (mail !== false && mail.source) {
          await reader.take({
            raw: mail.source,
            receivedAt: new Date(mail.internalDate ?? Date.now()),
            isSeen: mail.flags?.has("\\Seen") ?? false,
            isOurs: which === "sent",
          });
        }
        await reachedAt(which, { validity, uid });
      }
      // An empty folder is known as well from now on.
      if (upTo[which]?.validity !== validity) {
        await reachedAt(which, { validity, uid: box.uidNext - 1 });
      }
    } finally {
      lock.release();
    }
  }

  const reachedAt = (which: "inbox" | "sent", at: TUpTo) => {
    upTo = { ...upTo, [which]: at };
    return reader.keep(upTo);
  };

  const readInbox = () => next((to) => readNew(to, "inbox", "INBOX"));
  const readSent = () =>
    next(async (to) => {
      if (sentPath) await readNew(to, "sent", sentPath);
      // Back where the news is, or it would wait for the wrong folder.
      await to.mailboxOpen("INBOX");
    });

  async function run() {
    if (isStopped) return;
    try {
      const to = await open(keys);
      if (isStopped) return to.close();
      client = to;
      upTo = await reader.resume();
      sentPath =
        (await to.list()).find(({ specialUse }) => specialUse === "\\Sent")
          ?.path ?? null;
      to.on("exists", () => void readInbox().catch(() => undefined));
      to.once("close", () => {
        client = null;
        if (!isStopped) {
          later("connect", RETRY_MS[0] as number, () => void run());
        }
      });
      await readInbox();
      await readSent();
      if (client !== to) return;
      failures = 0;
      reader.trouble(null);
      const again = () => {
        if (isStopped || client !== to) return;
        void readSent().catch(() => undefined);
        later("sent", SENT_MS, again);
      };
      later("sent", SENT_MS, again);
    } catch (error) {
      const broken = client;
      client = null;
      broken?.close();
      if (isStopped) return;
      const isFinal = error instanceof MailboxRefused;
      log.warn("A mailbox could not be read", { reason: String(error) });
      if (isFinal || failures >= 2) {
        reader.trouble({
          message: isFinal
            ? "The mailbox no longer takes this password. Paste a new one."
            : "The mail server does not answer. It is tried again.",
          isFinal,
        });
      }
      const wait = RETRY_MS[Math.min(failures, RETRY_MS.length - 1)] as number;
      failures++;
      later("connect", isFinal ? REFUSED_MS : wait, () => void run());
    }
  }
  void run();

  return {
    keys: JSON.stringify(keys),
    stop: () => {
      isStopped = true;
      clearTimeout(timers.connect ?? undefined);
      clearTimeout(timers.sent ?? undefined);
      client?.close();
    },
    file: (raw) =>
      void next(async (to) => {
        if (sentPath) await to.append(sentPath, raw, ["\\Seen"]);
      }).catch(() => undefined),
    seen: (messageId) =>
      void next(async (to) => {
        await to.mailboxOpen("INBOX");
        const uids = await to.search(
          { header: { "message-id": messageId } },
          { uid: true }
        );
        if (uids && uids.length > 0) {
          await to.messageFlagsAdd(uids, ["\\Seen"], { uid: true });
        }
      }).catch(() => undefined),
  };
}
