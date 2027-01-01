import type { TCard, TCardButton, TShownNative } from "@palaloe/contracts";
import type { TJson } from "./rest";

/**
 * What programs lay out instead of writing it: cards ("embeds"), and the newer kind of
 * message that is made of parts ("components"). Both end up as words, cards and buttons.
 */

const isObject = (value: unknown): value is TJson =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const objects = (value: unknown): TJson[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
const text = (value: unknown, most = 4096) =>
  typeof value === "string" && value.trim() !== ""
    ? value.slice(0, most)
    : null;
/** Only where a browser may be sent. */
const address = (value: unknown) => {
  const url = text(value, 2048);
  return url && /^https?:\/\//i.test(url) ? url : null;
};

const BUTTON = 2;
const TEXT = 10;
const GALLERY = 12;

/** Every part of it, however deep it lies. */
function partsIn(list: unknown, depth = 0): TJson[] {
  if (depth > 4) return [];
  return objects(list).flatMap((part) => [
    part,
    ...partsIn(part.components, depth + 1),
    ...(isObject(part.accessory) ? partsIn([part.accessory], depth + 1) : []),
  ]);
}

/** Written by a program; a preview of a link, which Discord adds, is not one. */
const embedsIn = (message: TJson) =>
  objects(message.embeds).filter(({ type = "rich" }) => type === "rich");

/** What stands in its parts, as text. */
export const wordsIn = (message: TJson): string =>
  partsIn(message.components)
    .filter(({ type }) => type === TEXT)
    .flatMap(({ content }) => text(content) ?? [])
    .join("\n");

const FIELDS_MAX = 25;
const BUTTONS_MAX = 25;

/** `plain` puts names in place of the numbers Discord has for people and channels. */
export function cardsIn(
  message: TJson,
  plain: (text: string) => string
): TShownNative | null {
  const words = (value: unknown, most?: number) => {
    const said = text(value, most);
    return said && plain(said);
  };
  const cards: TCard[] = embedsIn(message)
    .map((embed) => ({
      title: words(embed.title, 256),
      url: address(embed.url),
      author: isObject(embed.author) ? words(embed.author.name, 256) : null,
      text: words(embed.description),
      fields: objects(embed.fields)
        .slice(0, FIELDS_MAX)
        .map((field) => ({
          name: words(field.name, 256) ?? "",
          text: words(field.value, 1024) ?? "",
          isShort: field.inline === true,
        })),
      footer: isObject(embed.footer) ? words(embed.footer.text, 2048) : null,
      colour:
        typeof embed.color === "number" && embed.color > 0
          ? `#${embed.color.toString(16).padStart(6, "0")}`
          : null,
    }))
    .filter(
      ({ title, author, text: said, fields, footer }) =>
        title || author || said || footer || fields.length > 0
    );
  const buttons: TCardButton[] = partsIn(message.components)
    .filter(({ type }) => type === BUTTON)
    .flatMap((button) => {
      const emoji = isObject(button.emoji) && !button.emoji.id;
      const label = [
        emoji ? text((button.emoji as TJson).name) : null,
        text(button.label, 80),
      ]
        .filter(Boolean)
        .join(" ");
      return label ? { label, url: address(button.url) } : [];
    })
    .slice(0, BUTTONS_MAX);
  return cards.length > 0 || buttons.length > 0
    ? { type: "cards", cards, buttons }
    : null;
}

const KEY = "card-";
/** Discord's own copy of a picture, never the address the program gave for it. */
const copyOf = (media: unknown) => {
  const url = isObject(media) ? address(media.proxy_url) : null;
  const host = url && new URL(url).hostname;
  return host && /(^|\.)discordapp\.(net|com)$/.test(host) ? url : null;
};
const picturesOf = (message: TJson) => [
  ...embedsIn(message).map(({ image }) => copyOf(image)),
  ...partsIn(message.components)
    .filter(({ type }) => type === GALLERY)
    .flatMap(({ items }) => objects(items).map(({ media }) => copyOf(media))),
];
/** The pictures in it, as files with a name of our own. */
export const picturesIn = (message: TJson): TJson[] =>
  picturesOf(message).flatMap((url, i) =>
    url
      ? {
          id: `${KEY}${i}`,
          filename: "picture",
          // What kind, Discord says when it is asked for.
          isPicture: true,
          url,
        }
      : []
  );
export const pictureOf = (message: TJson, id: string): string | null =>
  id.startsWith(KEY)
    ? (picturesOf(message)[Number(id.slice(KEY.length))] ?? null)
    : null;

/** It answers a command, and is still thinking about it. */
export const isThinking = (message: TJson) =>
  (Number(message.flags ?? 0) & (1 << 7)) !== 0;
