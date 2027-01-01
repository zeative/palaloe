import { createHash } from "node:crypto";
import { apiUrl, isViaPhone } from "@palaloe/contracts";
import type { CrmPlatform } from "$generated/prisma/client/client";
import { readUpTo } from "$lib/read-up-to";
import { isLive } from "$pkg/connections";
import * as Discord from "$pkg/discord";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as Facebook from "$pkg/meta/facebook";
import { prisma } from "$pkg/prisma";
import * as Web from "$pkg/whatsapp-web";
import * as ContactRepository from "./contact.repository";
import * as Realtime from "./realtime";
import { isSample } from "./sample-id";

/**
 * What customers look like. The platforms' own links stop working within days,
 * so a picture is fetched once, made small, and given out from our database.
 * Its address changes when it does, so a browser never asks for it twice.
 *
 * They are fetched for chats someone has in front of them, one at a time: a
 * phone's owner does not look at five hundred faces a minute either.
 *
 * WhatsApp gives them for numbers linked by QR code, Instagram, Facebook and TikTok
 * Shop for whoever has written, Threads along with what they wrote. WhatsApp through
 * Meta and Shopee give none.
 */

/** Twice the largest one on screen, for sharp displays. */
const SIZE = 128;
const AGAIN_AFTER_MS = 7 * 24 * 3_600_000;
const RETRY_AFTER_MS = 3_600_000;
const PAUSE_MS = 1_200;
const MAX_WAITING = 500;
const MAX_REMEMBERED = 20_000;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 4096 * 4096;

/** Where the picture is now. Null: there is none. Undefined: it does not say. */
type TFind = () => Promise<string | null | undefined>;

/** Where one is kept: with a contact, or with someone in a group. */
type TPlace = {
  id: string;
  /** Undefined when whoever it is of is gone. */
  checkedAt: () => Promise<Date | null | undefined>;
  /** Undefined: what is there stays. */
  keep: (picture: TPicture | null | undefined) => Promise<void>;
};
type TPicture = { bytes: Uint8Array<ArrayBuffer>; version: string };
type TWanted = { place: TPlace; find: TFind; isNew: boolean };

const waiting: TWanted[] = [];
/** When to look again, to ask neither the database nor anyone else till then. */
const notBefore = new Map<string, number>();
let working = false;

function want(place: TPlace, find: TFind, isNew = false): void {
  const now = Date.now();
  if (!isNew && now < (notBefore.get(place.id) ?? 0)) return;
  if (waiting.length >= MAX_WAITING) return;
  if (notBefore.size > MAX_REMEMBERED) notBefore.clear();
  notBefore.set(place.id, now + AGAIN_AFTER_MS);
  waiting.push({ place, find, isNew });
  if (!working) void work();
}

/** `isNew`: the platform says it changed. */
export const wantOfContact = (id: string, find: TFind, isNew = false) =>
  want(contact(id), find, isNew);

/** The one of whoever a chat is with. */
export function wantFor(chat: {
  contactId: string;
  externalId: string;
  channel: { type: CrmPlatform; externalChannelId: string };
}): void {
  const { contactId, externalId, channel } = chat;
  if (isSample(contactId) || !isLive(channel)) return;
  const from = channel.externalChannelId;
  if (isViaPhone(channel)) {
    wantOfContact(contactId, () => Web.pictureUrl(from, externalId));
  } else if (channel.type === "INSTAGRAM") {
    wantOfContact(
      contactId,
      async () => (await Meta.instagramUserProfile(from, externalId)).picture
    );
  } else if (channel.type === "FACEBOOK") {
    wantOfContact(
      contactId,
      async () => (await Facebook.profile(from, externalId)).picture
    );
  }
}

/** Those of who wrote in a group, as far as they are here; the rest follow. */
export async function ofAuthors(
  ids: string[],
  channel: { type: CrmPlatform; externalChannelId: string }
): Promise<Record<string, string>> {
  const known = await prisma.crmGroupMember.findMany({
    where: { id: { in: ids }, avatarUrl: { not: null } },
    select: { id: true, avatarUrl: true },
  });
  if (isLive(channel)) {
    const from = channel.externalChannelId;
    for (const id of ids) {
      const onDiscord = Discord.Names.authorOf(id);
      want(member(id), async () =>
        onDiscord
          ? (Discord.Names.people.get(onDiscord)?.avatar ??
            Discord.avatarUrl(
              onDiscord,
              (await Discord.userOf(from, onDiscord)).avatar
            ))
          : Web.pictureUrl(from, id)
      );
    }
  }
  return Object.fromEntries(
    known.map(({ id, avatarUrl }) => [id, avatarUrl as string])
  );
}

const contact = (id: string): TPlace => ({
  id,
  checkedAt: async () => {
    const row = await ContactRepository.findRowById(id);
    return row ? row.pictureCheckedAt : undefined;
  },
  keep: async (picture) => {
    const pictureCheckedAt = new Date();
    if (picture === undefined) {
      await ContactRepository.update(id, { pictureCheckedAt });
      return;
    }
    if (picture) {
      const { bytes } = picture;
      await prisma.crmPicture.upsert({
        where: { contactId: id },
        create: { contactId: id, bytes },
        update: { bytes },
      });
    } else await prisma.crmPicture.deleteMany({ where: { contactId: id } });
    const avatarUrl =
      picture && `${apiUrl.crm.contactPicture(id)}?v=${picture.version}`;
    const { category } = await ContactRepository.update(id, {
      pictureCheckedAt,
      avatarUrl,
    });
    Realtime.publish(category, "contact_updated", {
      contactId: id,
      changes: { avatarUrl },
    });
  },
});

const member = (id: string): TPlace => ({
  id,
  checkedAt: async () =>
    (
      await prisma.crmGroupMember.findUnique({
        where: { id },
        select: { pictureCheckedAt: true },
      })
    )?.pictureCheckedAt ?? null,
  keep: async (picture) => {
    const url =
      picture && `${apiUrl.crm.memberPicture(id)}?v=${picture.version}`;
    const row = {
      pictureCheckedAt: new Date(),
      ...(picture === undefined
        ? {}
        : { picture: picture?.bytes ?? null, avatarUrl: url }),
    };
    await prisma.crmGroupMember.upsert({
      where: { id },
      create: { id, ...row },
      update: row,
      select: { id: true },
    });
    if (url !== undefined) {
      Realtime.publish("WHATSAPP", "author_picture", { authorId: id, url });
    }
  },
});

async function work() {
  working = true;
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    try {
      if (await look(next)) await Bun.sleep(PAUSE_MS);
    } catch (error) {
      notBefore.set(next.place.id, Date.now() + RETRY_AFTER_MS);
      log.warn("A customer's picture was not fetched", {
        reason: error instanceof Error ? error.message : String(error),
      });
      await Bun.sleep(PAUSE_MS);
    }
  }
  working = false;
}

/** Resolves to whether anyone was asked. */
async function look({ place, find, isNew }: TWanted): Promise<boolean> {
  const checkedAt = await place.checkedAt();
  if (checkedAt === undefined) return false;
  const age = Date.now() - (checkedAt?.getTime() ?? 0);
  if (!isNew && age < AGAIN_AFTER_MS) return false;
  const url = await find();
  if (!url) {
    await place.keep(url === null ? null : undefined);
    return true;
  }
  const bytes = await small(url);
  const version = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
  await place.keep({ bytes, version });
  return true;
}

const MAX_TURNS = 3;
/** Follows a platform to where it keeps them, and nowhere without HTTPS. */
async function fetched(url: string): Promise<Response> {
  const signal = AbortSignal.timeout(15_000);
  let at = url;
  for (let turn = 0; turn <= MAX_TURNS; turn++) {
    if (!at.startsWith("https://")) break;
    const response = await fetch(at, { redirect: "manual", signal });
    if (response.ok) return response;
    const next = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !next) {
      throw new Error(`HTTP ${response.status}`);
    }
    at = new URL(next, at).href;
  }
  throw new Error("Not a safe address");
}

/** Drawn anew as well, so what is kept and shown is a picture and nothing else. */
export async function small(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const { bytes, isWhole } = await readUpTo(await fetched(url), MAX_BYTES);
  if (!isWhole) throw new Error("Too big");
  const image = new Bun.Image(bytes, {
    maxPixels: MAX_PIXELS,
  });
  return new Uint8Array(
    await image
      .resize(SIZE, SIZE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .bytes()
  );
}

export const ofContact = async (contactId: string) =>
  (await prisma.crmPicture.findUnique({ where: { contactId } }))?.bytes ?? null;

export const ofMember = async (id: string) =>
  (
    await prisma.crmGroupMember.findUnique({
      where: { id },
      select: { picture: true },
    })
  )?.picture ?? null;
