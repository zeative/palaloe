import { clsx } from "clsx";
import { Icon } from "./icon";

export type TChannel =
  | "whatsapp"
  | "whatsapp-qr"
  | "instagram"
  | "facebook"
  | "threads"
  | "tiktok"
  | "discord"
  | "email"
  | "shopee"
  | "tiktok-shop";

export const LOGO: Record<TChannel, string> = {
  whatsapp: "brand:whatsapp-meta",
  "whatsapp-qr": "logos:whatsapp-icon",
  instagram: "brand:instagram",
  facebook: "logos:facebook",
  threads: "brand:threads",
  tiktok: "brand:tiktok",
  discord: "logos:discord-icon",
  email: "solar:letter-bold",
  shopee: "brand:shopee",
  "tiktok-shop": "brand:tiktok-shop",
};

/** The same name always gets the same colour, and the one it has in the app. */
function hueOf(name: string) {
  let hash = 0x811c9dc5;
  for (const char of name)
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return hash % 360;
}

const initialsOf = (name: string) =>
  name
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");

/** Someone's initials, and in the corner the channel they write on. */
export function Person({
  name,
  channel,
  size = 44,
  ring = "bg-rail",
}: {
  name: string;
  channel?: TChannel;
  size?: number;
  /** What it lies on, which the logo is cut out of. */
  ring?: string;
}) {
  return (
    <span aria-hidden className="relative shrink-0">
      <span
        className="face grid place-items-center rounded-full font-semibold select-none"
        style={
          {
            "--hue": hueOf(name),
            width: size,
            height: size,
            fontSize: Math.max(10, Math.round(size * 0.35)),
          } as React.CSSProperties
        }
      >
        {initialsOf(name)}
      </span>
      {channel ? (
        <span
          className={clsx(
            "absolute -right-1 -bottom-0.5 rounded-full p-0.5",
            ring,
          )}
        >
          <Icon name={LOGO[channel]} className="size-3.5" />
        </span>
      ) : null}
    </span>
  );
}
