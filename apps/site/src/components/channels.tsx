import { DOCS } from "@/lib/links";
import { Coming } from "./coming";
import { Icon } from "./icon";
import { LOGO, type TChannel } from "./person";

const COLUMNS = [
  "You reply",
  "AI replies",
  "Calls",
  "Comments",
  "Campaigns",
] as const;

/** True: it works. Words: it does, but; the longer ones for a phone. */
type TWorks = boolean | [cell: string, line: string];

const SOON: TWorks = ["Within 24 hours", "You reply within 24 hours"];

/** From docs/channels.md. */
const CHANNELS: {
  channel: TChannel;
  name: string;
  how?: string;
  works: TWorks[];
}[] = [
  {
    channel: "whatsapp-qr",
    name: "WhatsApp",
    how: "by QR code",
    works: [
      true,
      true,
      ["Off by default", "Calls off by default"],
      false,
      true,
    ],
  },
  {
    channel: "whatsapp",
    name: "WhatsApp",
    how: "through Meta",
    works: [SOON, true, true, false, true],
  },
  {
    channel: "instagram",
    name: "Instagram",
    works: [SOON, true, false, true, true],
  },
  {
    channel: "facebook",
    name: "Facebook",
    works: [SOON, true, false, true, false],
  },
  {
    channel: "threads",
    name: "Threads",
    works: [
      ["In public", "You reply in public"],
      ["In public", "AI replies in public"],
      false,
      false,
      false,
    ],
  },
  {
    channel: "tiktok",
    name: "TikTok",
    works: [
      true,
      true,
      false,
      ["Buying intent", "Comments with buying intent"],
      false,
    ],
  },
  {
    channel: "discord",
    name: "Discord",
    works: [true, true, false, false, false],
  },
  {
    channel: "tiktok-shop",
    name: "TikTok Shop",
    works: [true, true, false, false, false],
  },
  {
    channel: "shopee",
    name: "Shopee",
    works: [
      ["In Seller Centre", "You reply in Seller Centre"],
      false,
      false,
      false,
      false,
    ],
  },
  {
    channel: "email",
    name: "Email",
    works: [true, true, false, false, false],
  },
];

/** What works, as a sentence: a phone has no room for the table. */
const lineOf = (works: TWorks[]) =>
  works
    .map((it, i) => (it === true ? COLUMNS[i]! : it ? it[1] : null))
    .filter((words) => words !== null)
    .map((words, i) =>
      i > 0 && !words.startsWith("AI")
        ? words[0]!.toLowerCase() + words.slice(1)
        : words,
    )
    .join(", ");

export function Channels() {
  return (
    <section id="channels" className="wrap pt-20 md:pt-32">
      <h2 className="type-section max-w-[17ch]">
        Connect WhatsApp by scanning a code
      </h2>
      <p className="type-lead text-muted-foreground mt-4">
        The rest is set up in the browser too, with as many accounts as you
        have.
      </p>
      <ul className="mt-8 md:hidden">
        {CHANNELS.map(({ channel, name, how, works }) => (
          <li key={channel} className="flex gap-3.5 border-t py-3.5">
            <Icon name={LOGO[channel]} className="mt-0.5 size-5.5" />
            <div>
              <p className="font-medium">
                {name}
                {how ? ` ${how}` : null}
              </p>
              <p className="text-muted-foreground mt-0.5 text-[0.9375rem] leading-snug">
                {lineOf(works)}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-14 hidden md:block">
        <table className="w-full text-left text-[0.9375rem]">
          <thead>
            <tr className="text-muted-foreground text-sm">
              <th scope="col" className="pb-3 font-medium">
                <span className="sr-only">Channel</span>
              </th>
              {COLUMNS.map((name) => (
                <th key={name} scope="col" className="pb-3 pl-4 font-medium">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CHANNELS.map(({ channel, name, how, works }) => (
              <tr key={channel} className="border-t">
                <th scope="row" className="py-3.5 font-medium">
                  <span className="flex items-center gap-3 whitespace-nowrap">
                    <Icon name={LOGO[channel]} className="size-5.5" />
                    <span>
                      {name}
                      {how ? (
                        <span className="text-muted-foreground font-normal">
                          {" "}
                          {how}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </th>
                {works.map((it, i) => (
                  <td key={COLUMNS[i]} className="py-3.5 pl-4">
                    <Works it={it} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-muted-foreground mt-6 text-sm">
        <ul className="flex max-w-[48rem] flex-col gap-2">
          <li>
            Linking by QR code is not official: WhatsApp may block a number that
            writes to or calls strangers. Calls on it start switched off.
          </li>
          <li>
            TikTok only passes on comments it marks as buying intent, for
            accounts in Indonesia, Vietnam and Thailand.
          </li>
          <li>
            <a
              href={DOCS.channels}
              className="text-foreground font-medium underline underline-offset-4"
            >
              How each one is connected
            </a>
          </li>
        </ul>
      </div>
      <Coming />
    </section>
  );
}

function Works({ it }: { it: TWorks }) {
  if (it === false)
    return (
      <>
        <span aria-hidden className="bg-input block h-px w-3" />
        <span className="sr-only">No</span>
      </>
    );
  if (it === true)
    return (
      <>
        <Icon name="solar:check-circle-bold" className="size-5" />
        <span className="sr-only">Yes</span>
      </>
    );
  return <span className="text-sm">{it[0]}</span>;
}
