"use client";

import { clsx } from "clsx";
import { useState } from "react";
import { BrandMark } from "./brand";
import { Icon } from "./icon";
import { Message } from "./message";
import { Person } from "./person";

const INK = "#1a1a18";
const WHITE = "#ffffff";

/**
 * The accents the app offers (Settings, Appearance), with the shades it works
 * out from them: apps/web/src/utils/palette.ts. `soft` and `text` have a value
 * for the light and one for the dark.
 */
const ACCENTS = [
  {
    name: "Saffron",
    brand: "#f5be2e",
    on: "#2a1f00",
    ground: INK,
    soft: ["#fdf3d4", "rgb(245 190 46 / 13%)"],
    text: ["#8a6200", "#f3c85e"],
  },
  {
    name: "Tangerine",
    brand: "#ff7a45",
    on: "#33160b",
    ground: INK,
    soft: ["#ffece5", "rgb(255 122 69 / 18%)"],
    text: ["#b1420c", "#fda483"],
  },
  {
    name: "Watermelon",
    brand: "#ef5a6f",
    on: "#331417",
    ground: INK,
    soft: ["#ffebec", "rgb(239 90 111 / 18%)"],
    text: ["#c12c4a", "#ff9ea6"],
  },
  {
    name: "Orchid",
    brand: "#e667b1",
    on: "#301524",
    ground: INK,
    soft: ["#ffeaf4", "rgb(230 103 177 / 18%)"],
    text: ["#b1337f", "#fb9acd"],
  },
  {
    name: "Violet",
    brand: "#8b6cf6",
    on: "#1a1630",
    ground: INK,
    soft: ["#f0effe", "rgb(139 108 246 / 18%)"],
    text: ["#6f4cd3", "#bcb2ff"],
  },
  {
    name: "Cornflower",
    brand: "#4c7df0",
    on: "#0f1a32",
    ground: INK,
    soft: ["#eaf1ff", "rgb(76 125 240 / 18%)"],
    text: ["#3361d1", "#9fbdfc"],
  },
  {
    name: "Lagoon",
    brand: "#1ba7b8",
    on: "#00252a",
    ground: INK,
    soft: ["#d9f8fc", "rgb(27 167 184 / 18%)"],
    text: ["#09737f", "#58d1e3"],
  },
  {
    name: "Fern",
    brand: "#2ea86a",
    on: "#062615",
    ground: INK,
    soft: ["#dbfae5", "rgb(46 168 106 / 18%)"],
    text: ["#0d7646", "#70d79a"],
  },
  {
    name: "Ink",
    brand: "#1a1a19",
    on: WHITE,
    ground: WHITE,
    soft: ["#f1f1f0", "rgb(237 237 239 / 10%)"],
    text: ["#1a1a19", "#bebebc"],
  },
] as const;

type TAccent = (typeof ACCENTS)[number];

/** The languages of the app, and what its inbox says in each. */
const LANGUAGES = {
  en: {
    name: "English",
    replying: "AI replying",
    asks: "Hello, who is this?",
    ai: (shop: string) => `${shop} AI`,
    answers: (shop: string) => `I'm the assistant of ${shop}. How can I help?`,
    write: "Write a reply",
    replies: "AI replies",
  },
  id: {
    name: "Bahasa Indonesia",
    replying: "AI membalas",
    asks: "Halo, ini siapa ya?",
    ai: (shop: string) => `AI ${shop}`,
    answers: (shop: string) =>
      `Aku asisten ${shop}. Ada yang bisa dibantu, kak?`,
    write: "Tulis balasan",
    replies: "Balasan AI",
  },
} as const;
type TLanguage = keyof typeof LANGUAGES;

/** Dresses the whole page, as choosing one in the app dresses all of it. */
function wear({ brand, on, ground, soft, text }: TAccent) {
  const page = document.documentElement.style;
  page.setProperty("--brand", brand);
  page.setProperty("--brand-foreground", on);
  page.setProperty("--on-ground", ground);
  page.setProperty("--brand-soft", `light-dark(${soft[0]}, ${soft[1]})`);
  page.setProperty("--brand-text", `light-dark(${text[0]}, ${text[1]})`);
}

export function Yours() {
  const [accent, setAccent] = useState<TAccent>(ACCENTS[0]);
  const [name, setName] = useState("");
  const shop = name.trim() || "Senja";
  const [language, setLanguage] = useState<TLanguage>("en");
  const say = LANGUAGES[language];

  return (
    <section
      aria-labelledby="yours"
      className="wrap text-on-ground grid grid-cols-1 items-center gap-x-20 gap-y-12 pt-24 md:pt-36 lg:grid-cols-[1fr_32rem]"
    >
      <div>
        <h2 id="yours" className="type-section">
          Your name on it, in your colour and language
        </h2>
        <div className="mt-9 flex max-w-[25.5rem] flex-col gap-7">
          <label className="text-[0.9375rem] font-medium">
            Name
            <input
              value={name}
              maxLength={24}
              placeholder="Senja"
              onChange={(event) => setName(event.target.value)}
              className="placeholder:text-on-ground/60 mt-2 block h-12 w-full rounded-xl bg-transparent px-4 text-base shadow-[inset_0_0_0_1.5px_currentcolor] outline-none focus:shadow-[inset_0_0_0_3px_currentcolor]"
            />
          </label>
          <fieldset>
            <legend className="text-[0.9375rem] font-medium">Colour</legend>
            <div className="mt-2.5 -ml-1 flex sm:gap-1">
              {ACCENTS.map((one) => (
                <label
                  key={one.name}
                  title={one.name}
                  className="has-checked:ring-on-ground has-focus-visible:outline-on-ground grid aspect-square w-full max-w-10 cursor-pointer place-items-center rounded-full has-checked:ring-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
                >
                  <input
                    type="radio"
                    name="accent"
                    aria-label={one.name}
                    checked={one.name === accent.name}
                    onChange={() => {
                      setAccent(one);
                      wear(one);
                    }}
                    className="sr-only"
                  />
                  <span
                    className="size-6 rounded-full shadow-[0_0_0_2px_#fff,0_1px_3px_2px_rgb(0_0_0/12%)] sm:size-7"
                    style={{ background: one.brand }}
                  />
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-[0.9375rem] font-medium">Language</legend>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(Object.keys(LANGUAGES) as TLanguage[]).map((code) => (
                <label
                  key={code}
                  lang={code}
                  className="has-focus-visible:outline-on-ground flex h-11 cursor-pointer items-center rounded-xl px-4 text-[0.9375rem] font-medium shadow-[inset_0_0_0_1.5px_currentcolor] has-checked:shadow-[inset_0_0_0_3px_currentcolor] has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
                >
                  <input
                    type="radio"
                    name="language"
                    checked={code === language}
                    onChange={() => setLanguage(code)}
                    className="sr-only"
                  />
                  {LANGUAGES[code].name}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </div>

      <div
        aria-hidden
        className="bg-rail text-foreground shadow-window flex h-[24rem] rounded-[1.25rem] p-2"
      >
        <div className="flex w-14 shrink-0 flex-col items-center gap-1 pt-1.5 pr-2">
          <span className="bg-brand text-brand-foreground font-display mb-2 grid size-9 place-items-center rounded-[0.625rem] text-lg font-extrabold">
            {name.trim() ? (
              name.trim()[0]!.toUpperCase()
            ) : (
              <BrandMark size={22} />
            )}
          </span>
          {[
            "solar:inbox-bold",
            "solar:chart-2-linear",
            "solar:sparkles-linear",
          ].map((icon, i) => (
            <span
              key={icon}
              className={clsx(
                "relative grid size-9 place-items-center rounded-[0.625rem]",
                i === 0 && "bg-background shadow-lift",
              )}
            >
              <Icon name={icon} />
              {i === 0 ? (
                <span className="bg-brand text-brand-foreground absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[0.625rem] font-semibold">
                  3
                </span>
              ) : null}
            </span>
          ))}
        </div>
        <div className="bg-background shadow-lift flex min-w-0 flex-1 flex-col rounded-[0.875rem]">
          <div className="flex items-center gap-2.5 px-4 py-3">
            <Person name="Raka Pradana" size={36} />
            <p className="mr-auto truncate text-[0.9375rem] font-medium">
              Raka Pradana
            </p>
            <span className="bg-brand-soft text-brand-text text-2xs flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 font-medium whitespace-nowrap">
              <Icon name="solar:sparkles-linear" className="size-3" />
              {say.replying}
            </span>
          </div>
          <div className="flex flex-1 flex-col justify-end gap-3 px-4 pb-4">
            <Message by="them" time="10:02">
              {say.asks}
            </Message>
            <Message by="ai" name={say.ai(shop)} time="10:02">
              {say.answers(shop)}
            </Message>
            <div className="shadow-float mt-2 flex items-center gap-2 rounded-2xl p-2 pl-4 text-[0.875rem]">
              <span className="text-subtle-foreground mr-auto">
                {say.write}
              </span>
              <span className="text-brand-text flex items-center gap-1.5 text-xs font-medium">
                {say.replies}
                <span className="bg-brand flex h-4.5 w-8 justify-end rounded-full p-0.5">
                  <span className="size-3.5 rounded-full bg-white" />
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
