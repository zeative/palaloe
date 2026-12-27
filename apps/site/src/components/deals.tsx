"use client";

import { clsx } from "clsx";
import { useState } from "react";
import { Icon } from "./icon";
import { LOGO, Person, type TChannel } from "./person";

const STAGES = [
  { name: "New", dot: "bg-[#8fbaff]" },
  { name: "Talking", dot: "bg-[#ffab61]" },
  { name: "Offer sent", dot: "bg-[#c1a6ff]" },
  { name: "Won", dot: "bg-[#b9e35c]" },
];
const WON = STAGES.length - 1;

type TDeal = {
  name: string;
  who: string;
  on: TChannel;
  amount: number;
  /** What comes next for it. */
  next?: string;
  byAi?: boolean;
  /** Where it is to begin with. */
  at: number;
};
const DEALS: TDeal[] = [
  {
    name: "40 linen shirts for the staff",
    who: "Andi Saputra",
    on: "whatsapp",
    amount: 9_800_000,
    next: "Call tomorrow",
    at: 2,
  },
  {
    name: "Linen shirt, M",
    who: "Dewi Lestari",
    on: "shopee",
    amount: 289_000,
    byAi: true,
    at: 0,
  },
  {
    name: "2 white dresses",
    who: "Nadia Kirana",
    on: "tiktok",
    amount: 890_000,
    next: "Wed",
    at: 1,
  },
  {
    name: "Uniforms, second batch",
    who: "Hotel Senja",
    on: "email",
    amount: 14_200_000,
    next: "Today",
    at: 1,
  },
  {
    name: "6 batik shirts",
    who: "Bagus Hidayat",
    on: "instagram",
    amount: 1_350_000,
    at: 3,
  },
];

const rupiah = (amount: number) => `Rp ${amount.toLocaleString("en-US")}`;

const MORE = [
  ["solar:user-rounded-linear", "One page per customer"],
  ["solar:check-circle-linear", "Tasks that remind you"],
  ["solar:buildings-2-linear", "Companies and their people"],
  ["solar:clipboard-text-linear", "Fields of your own"],
  ["solar:file-send-linear", "In from a file, and out again"],
] as const;

/** A board like the app's. A press sends a deal on to the next stage. */
export function Deals() {
  const [at, setAt] = useState(() => DEALS.map((deal) => deal.at));
  const won = DEALS.reduce(
    (sum, { amount }, i) => sum + (at[i] === WON ? amount : 0),
    0,
  );
  const isAllWon = at.every((stage) => stage === WON);

  return (
    <section id="deals" className="wrap pt-28 md:pt-44">
      <h2 className="type-section">
        <span className="block">It starts as a chat.</span> It ends as a sale.
      </h2>
      <p className="type-lead text-muted-foreground mt-6 max-w-[38rem]">
        The AI writes down who wants to buy. Press a deal to move it along.
      </p>
      <div className="no-bar -mx-5 mt-10 overflow-x-auto px-5 md:mx-0 md:mt-14 md:px-0">
        <ol className="bg-rail grid w-max grid-cols-[repeat(4,15.5rem)] gap-2 rounded-2xl p-2 md:w-auto md:grid-cols-4 md:rounded-[1.25rem] md:p-3">
          {STAGES.map(({ name, dot }, stage) => {
            const here = DEALS.flatMap((deal, i) =>
              at[i] === stage ? [{ deal, i }] : [],
            );
            return (
              <li key={name} className="flex min-h-80 flex-col gap-2 p-1">
                <h3 className="flex h-9 items-center gap-2 px-2 text-[0.9375rem] font-semibold">
                  <span className={clsx("size-2.5 rounded-full", dot)} />
                  {name}
                  {here.length > 0 ? (
                    <span className="text-subtle-foreground font-normal tabular-nums">
                      {here.length}
                    </span>
                  ) : null}
                  {stage === WON && won > 0 ? (
                    <span className="text-muted-foreground ml-auto text-[0.8125rem] font-normal tabular-nums">
                      {rupiah(won)}
                    </span>
                  ) : null}
                </h3>
                {here.map(({ deal, i }) => (
                  <button
                    key={deal.name}
                    type="button"
                    disabled={stage === WON}
                    title={
                      stage === WON
                        ? undefined
                        : `To ${STAGES[stage + 1]?.name}`
                    }
                    onClick={() => setAt((now) => now.with(i, stage + 1))}
                    className="bg-card shadow-lift enabled:hover:shadow-float flex flex-col gap-2 rounded-xl px-3.5 py-3 text-left transition-shadow duration-150"
                  >
                    <span className="flex w-full items-start gap-2 leading-snug font-medium">
                      <span className="min-w-0 flex-1">{deal.name}</span>
                      {deal.byAi ? (
                        <Icon
                          name="solar:sparkles-linear"
                          className="text-brand-text mt-0.5 size-4"
                        />
                      ) : null}
                    </span>
                    <span className="text-muted-foreground flex w-full items-center gap-2 text-[0.875rem]">
                      <Person name={deal.who} size={22} />
                      <span className="truncate">{deal.who}</span>
                      <Icon name={LOGO[deal.on]} className="ml-auto size-3.5" />
                    </span>
                    <span className="flex w-full items-baseline justify-between gap-2">
                      <span className="font-display font-bold tabular-nums">
                        {rupiah(deal.amount)}
                      </span>
                      {deal.next && stage !== WON ? (
                        <span
                          className={clsx(
                            "text-[0.8125rem]",
                            deal.next === "Today"
                              ? "text-foreground font-medium"
                              : "text-muted-foreground",
                          )}
                        >
                          {deal.next}
                        </span>
                      ) : null}
                    </span>
                  </button>
                ))}
                {stage === 0 && isAllWon ? (
                  <button
                    type="button"
                    onClick={() => setAt(DEALS.map((deal) => deal.at))}
                    className="text-muted-foreground hover:text-foreground px-2 py-1 text-left text-[0.9375rem] font-medium transition-colors duration-150"
                  >
                    Start over
                  </button>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
      <ul className="mt-12 flex flex-wrap gap-x-9 gap-y-4">
        {MORE.map(([icon, words]) => (
          <li
            key={words}
            className="flex items-center gap-2.5 text-[1.0625rem] font-medium"
          >
            <Icon name={icon} />
            {words}
          </li>
        ))}
      </ul>
    </section>
  );
}
