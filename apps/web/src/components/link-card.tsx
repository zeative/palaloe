import { DEFAULT_ACCENT, type TAppearance } from "@palaloe/contracts";
import { APP_NAME, taglineIn } from "@/constants/brand";
import { onAccent, toneSwatch } from "@/utils/palette";

/**
 * The picture that comes with a shared link while there is none of the
 * install's own: its logo and name, in its colours, beside an inbox. Drawn
 * twice from here, by the server as a PNG (server/link-card.ts) and in
 * Appearance as it will be. The server's drawing knows flex boxes and inline
 * styles, no classes.
 */

export const LINK_CARD = { width: 1200, height: 630 } as const;

/** Counted up when it is drawn another way: everyone keeps the one they have. */
const DRAWING = 1;

const INK = "#1a1a18";

type TLook = Pick<
  TAppearance,
  | "name"
  | "language"
  | "accent"
  | "tone"
  | "tint"
  | "logo"
  | "icon"
  | "linkTitle"
  | "linkText"
>;

/** What the link says beside its picture. */
export const linkSays = (
  look: Pick<TAppearance, "name" | "language" | "linkTitle" | "linkText">,
) => ({
  title: look.linkTitle ?? look.name ?? APP_NAME,
  text: look.linkText ?? taglineIn(look.language),
});

/** Nothing of their own yet: Palaloe's picture says it better. */
export const isPlain = (look: TLook) =>
  !look.name && !look.logo && !look.icon && !look.linkTitle && !look.linkText;

/** Other when the card would be: a new address, so nobody keeps the old one. */
export function linkCardVersion(look: TLook): string {
  const { title, text } = linkSays(look);
  const { accent, tone, tint, logo, icon } = look;
  let hash = 5381;
  for (const sign of JSON.stringify([
    DRAWING,
    title,
    text,
    accent,
    tone,
    tint,
    logo,
    icon,
  ]))
    hash = ((hash * 33) ^ sign.codePointAt(0)!) >>> 0;
  return hash.toString(36);
}

/** An inbox in small: who waits has the accent. */
function inbox(accent: string): string {
  const rows = [
    ["hsl(265 55% 91%)", "#2ba160", 118, 196, true],
    ["hsl(340 55% 91%)", "#d63f7e", 96, 170, true],
    ["hsl(25 55% 91%)", "#ee5a2c", 128, 184, false],
    ["hsl(175 55% 91%)", "#1a1a18", 104, 160, false],
    ["hsl(215 55% 91%)", "#2ba160", 112, 132, false],
  ] as const;
  const bar = (x: number, y: number, w: number, h: number, fill: string) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"/>`;
  const chats = rows.map(([face, channel, name, words, waits], i) => {
    const y = 139 + i * 64;
    const ground = i === 0 ? "#f0f0ed" : "#ffffff";
    return [
      i === 0
        ? `<rect x="12" y="${y - 29}" width="354" height="58" rx="12" fill="${ground}"/>`
        : "",
      `<circle cx="46" cy="${y}" r="18" fill="${face}"/>`,
      `<circle cx="59" cy="${y + 13}" r="8" fill="${channel}" stroke="${ground}" stroke-width="3"/>`,
      bar(80, y - 14, name, 10, waits ? INK : "#3a3a36"),
      bar(80, y + 5, words, 9, waits ? "#bdbdb6" : "#dcdcd6"),
      bar(314, y - 14, 36, 8, waits ? accent : "#dcdcd6"),
      waits ? bar(332, y + 3, 18, 18, accent) : "",
    ].join("");
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="378" height="438" viewBox="0 0 378 438"><rect x=".75" y=".75" width="376.5" height="436.5" rx="21.5" fill="#fff" stroke="#e6e6e2" stroke-width="1.5"/>${bar(24, 26, 86, 14, INK)}<rect x="24" y="58" width="330" height="34" rx="10" fill="#f0f0ed"/><rect x="27.5" y="61.5" width="107" height="27" rx="8" fill="#fff" stroke="#eaeae6"/>${chats.join("")}</svg>`;
}

/** As large as it goes on two or three lines. */
const nameSize = (name: string) =>
  name.length <= 10 ? 96 : name.length <= 20 ? 78 : name.length <= 32 ? 64 : 54;

export function LinkCard({
  look,
  logo,
  font,
}: {
  look: TLook;
  /** The address of their logo, or of their icon. */
  logo: string | null;
  font: string;
}) {
  const { title, text } = linkSays(look);
  const accent = look.accent || DEFAULT_ACCENT;
  return (
    <div
      style={{
        ...LINK_CARD,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 80px",
        backgroundColor: toneSwatch(look).ground,
        color: INK,
        fontFamily: font,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          width: 600,
        }}
      >
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logo}
            alt=""
            height={84}
            style={{ height: 84, maxWidth: 420, objectFit: "contain" }}
          />
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 84,
              height: 84,
              borderRadius: 24,
              backgroundColor: accent,
              color: onAccent(accent),
              fontSize: 48,
              fontWeight: 800,
            }}
          >
            {[...title][0]?.toUpperCase()}
          </div>
        )}
        <div
          style={{
            display: "flex",
            marginTop: 44,
            fontSize: nameSize(title),
            fontWeight: 800,
            lineHeight: 1.06,
            letterSpacing: "-0.035em",
          }}
        >
          {title}
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 24,
            maxHeight: 152,
            overflow: "hidden",
            color: "#5c5c56",
            fontSize: 28,
            fontWeight: 500,
            lineHeight: 1.36,
          }}
        >
          {text}
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`data:image/svg+xml,${encodeURIComponent(inbox(accent))}`}
        alt=""
        width={378}
        height={438}
        style={{
          borderRadius: 22,
          boxShadow: "0 18px 44px rgba(20, 20, 10, 0.12)",
        }}
      />
    </div>
  );
}
