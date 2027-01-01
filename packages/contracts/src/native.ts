import { z } from "zod";
import { callText, type TCallRecord } from "./calls";
import { formatWhatsappNumber } from "./phone";

/**
 * What a message can be besides text and files, in the platform's own form: a
 * contact to save, a place on the map, a poll. The customer gets the real
 * thing, not a picture or a line of text about it.
 */

const name = z.string().trim().min(1).max(120);

const contactSchema = z.strictObject({
  type: z.literal("contact"),
  people: z
    .array(
      z.strictObject({
        name,
        /** International digits. */
        phone: z.string().regex(/^[1-9]\d{6,14}$/),
      })
    )
    .min(1)
    .max(5),
});

const locationSchema = z.strictObject({
  type: z.literal("location"),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  name: z.string().trim().max(120).optional(),
  address: z.string().trim().max(250).optional(),
});

const distinct = (values: string[]) =>
  new Set(values.map((value) => value.toLowerCase())).size === values.length;

const pollSchema = z.strictObject({
  type: z.literal("poll"),
  question: z.string().trim().min(1, "Ask something").max(255),
  options: z
    .array(z.string().trim().min(1).max(100))
    .min(2, "Give at least two answers")
    .max(12)
    .refine(distinct, "Two answers are the same"),
  /** More than one answer may be picked. */
  isMultiple: z.boolean(),
});

const buttonsSchema = z.strictObject({
  type: z.literal("buttons"),
  /** Tapped to answer the message they are under. */
  options: z
    .array(z.string().trim().min(1).max(20))
    .min(1)
    .max(3)
    .refine(distinct, "Two buttons are the same"),
});

export const nativeSchema = z.discriminatedUnion("type", [
  contactSchema,
  locationSchema,
  pollSchema,
  buttonsSchema,
]);
/** What can be sent. */
export type TNative = z.infer<typeof nativeSchema>;
export type TNativeType = TNative["type"];

type TPrice = { amount: number; currency: string };

export type TCard = {
  title: string | null;
  url: string | null;
  author: string | null;
  text: string | null;
  fields: { name: string; text: string; isShort: boolean }[];
  footer: string | null;
  /** "#5865f2", of the line beside it. */
  colour: string | null;
};
/** Only one that leads somewhere can be pressed from here. */
export type TCardButton = { label: string; url: string | null };

/** What can be shown: that, and what only a customer sends. */
export type TShownNative =
  | {
      type: "contact";
      /** `phone` is as the phone it came from wrote it. */
      people: { name: string; phone: string | null }[];
    }
  | (z.infer<typeof locationSchema> & { isLive?: boolean })
  | (z.infer<typeof pollSchema> & {
      /** Who picked what, by their address. */
      votes?: Record<string, { name: string; options: string[] }>;
    })
  | z.infer<typeof buttonsSchema>
  /** A product of the shop's WhatsApp catalog they ask about. */
  | { type: "product"; title: string; price: TPrice | null; url: string | null }
  /** The cart they filled in it. */
  | {
      type: "order";
      items: { id: string; quantity: number; price: TPrice | null }[];
      count: number;
      total: TPrice | null;
    }
  /** What a program lays out on Discord: cards, and buttons under them. */
  | { type: "cards"; cards: TCard[]; buttons: TCardButton[] }
  | TCallRecord
  /** They were asked whether we may call them, and what they said. */
  | { type: "may-call"; answer: "yes" | "no" | null; until: string | null };

/** It in one line, for lists, notifications, searching and the AI. */
export function nativeText(native: TShownNative): string {
  switch (native.type) {
    case "contact":
      return `Contact: ${native.people
        .map(({ name, phone }) =>
          phone && /^\d+$/.test(phone)
            ? `${name} ${formatWhatsappNumber(phone)}`
            : [name, phone].filter(Boolean).join(" ")
        )
        .join(", ")}`;
    case "location":
      return `${native.isLive ? "Live location" : "Location"}: ${
        [native.name, native.address].filter(Boolean).join(", ") ||
        `${native.latitude}, ${native.longitude}`
      }`;
    case "poll":
      return `Poll: ${native.question} (${native.options.join(" / ")})`;
    case "buttons":
      return native.options.map((option) => `[${option}]`).join(" ");
    case "product":
      return `Product: ${native.title}`;
    case "order":
      return `Order: ${native.count} ${native.count === 1 ? "item" : "items"}`;
    case "cards":
      return [
        ...native.cards.flatMap(({ author, title, text, fields, footer }) => [
          author,
          title,
          text,
          ...fields.map((field) => `${field.name}: ${field.text}`),
          footer,
        ]),
        ...native.buttons.map(({ label }) => `[${label}]`),
      ]
        .filter(Boolean)
        .join("\n");
    case "call":
      return callText(native);
    case "may-call":
      return native.answer === null
        ? "Asked if we may call"
        : native.answer === "yes"
          ? "You may call them"
          : "They would rather not be called";
  }
}

/** A share link of Google Maps, for the place it is of. */
export const placeLinkSchema = z.strictObject({
  link: z.string().trim().min(3).max(2000),
});
export type TPlace = {
  latitude: number;
  longitude: number;
  name: string | null;
};

/** The coordinates in "-6.2,106.8" or a Google Maps address; null without any. */
export function placeIn(text: string): TPlace | null {
  let plain = text;
  try {
    plain = decodeURIComponent(text);
  } catch {
    // Not an encoded address.
  }
  const number = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
  const found =
    // The pin itself comes before where the map was centred.
    new RegExp(`!3d${number}!4d${number}`).exec(plain) ??
    new RegExp(
      `[?&](?:q|query|ll|destination)=(?:loc:)?${number},\\s*\\+?${number}`
    ).exec(plain) ??
    new RegExp(`/(?:search|place|dir)/${number},\\s*\\+?${number}`).exec(
      plain
    ) ??
    new RegExp(`@${number},${number}`).exec(plain) ??
    new RegExp(`^\\s*${number}\\s*[,;]\\s*${number}\\s*$`).exec(plain);
  if (!found) return null;
  const latitude = Number(found[1]);
  const longitude = Number(found[2]);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const title = /\/place\/([^/@?]+)/.exec(plain)?.[1]?.replaceAll("+", " ");
  return {
    latitude,
    longitude,
    name: title && !/^[-\d., ]+$/.test(title) ? title : null,
  };
}
