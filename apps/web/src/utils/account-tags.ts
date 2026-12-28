import {
  COLOURS,
  type TColour,
  type TCrmChannel,
  formatWhatsappNumber,
} from "@palaloe/contracts";

type TAccount = {
  id: string;
  type: string;
  name: string;
  sample: boolean;
  label: string | null;
  colour: TColour | null;
  createdAt: string;
};
export type TAccountTag = { text: string; colour: TColour };

/** "Kopi Senja Bandung" is KSB, "@kopi.senja" KS, "+62 812 …" its last two. */
function initials(name: string): string {
  const words = name.match(/\p{L}+/gu) ?? [];
  const [first] = words;
  if (!first) return name.replace(/\D/g, "").slice(-2) || "?";
  return (
    words.length === 1 ? first.slice(0, 2) : words.map(([a]) => a).join("")
  )
    .slice(0, 3)
    .toUpperCase();
}

/**
 * A few letters and a colour for every account that has a neighbour on its
 * platform; one on its own needs none, unless somebody gave it one. What was
 * chosen stands, and the rest is picked around it, never the same twice on one
 * platform. The oldest first, so a new account changes nobody else's.
 */
export function accountTags(accounts: TAccount[]): Map<string, TAccountTag> {
  const tags = new Map<string, TAccountTag>();
  const own = accounts
    .filter(({ sample }) => !sample)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const type of new Set(own.map((account) => account.type))) {
    const siblings = own.filter((account) => account.type === type);
    const texts = new Set(siblings.map(({ label }) => label));
    const colours = new Set(siblings.map(({ colour }) => colour));
    for (const { id, name, label, colour } of siblings) {
      if (siblings.length === 1 && !label && !colour) continue;
      let text = label;
      if (!text) {
        const base = initials(besideLogo(name));
        text = base;
        for (let n = 2; texts.has(text); n++) text = `${base.slice(0, 2)}${n}`;
        texts.add(text);
      }
      const free = COLOURS.find((one) => !colours.has(one));
      const shown = colour ?? free ?? COLOURS[tags.size % COLOURS.length];
      colours.add(shown);
      tags.set(id, { text, colour: shown });
    }
  }
  return tags;
}

/** "+62 878 …" out of "WhatsApp +62 878 …", beside a logo that says the rest. */
export const besideLogo = (name: string) =>
  name.replace(/^WhatsApp\s+(?=\+?\d)/, "");

/**
 * What customers know an account by: its number, its handle or its address. A
 * shop has nothing but its name, and a TikTok account's name is its handle.
 */
export function accountAddress(
  account: Pick<
    TCrmChannel,
    "type" | "name" | "phone" | "instagramUsername" | "externalChannelId"
  >,
): string {
  const { type, name, phone, instagramUsername } = account;
  if (type === "WHATSAPP" && phone) return formatWhatsappNumber(phone);
  if (type === "INSTAGRAM" && instagramUsername) return `@${instagramUsername}`;
  if (type === "EMAIL") return account.externalChannelId;
  return besideLogo(name);
}
