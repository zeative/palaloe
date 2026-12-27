"use client";

import { clsx } from "clsx";
import { useState } from "react";
import { Icon } from "./icon";
import { LOGO, type TChannel } from "./person";

type TRule = {
  /** What the visitor picks. */
  title: string;
  when: { icon: string; text: string; on: TChannel[] };
  /** None: every time. */
  only?: { text: string; chips: string[] };
  message: string;
  also: { icon: string; text: string };
};

const RULES: TRule[] = [
  {
    title: "Someone comments “price?”",
    when: {
      icon: "solar:chat-square-like-linear",
      text: "Someone comments on a post",
      on: ["instagram", "tiktok"],
    },
    only: {
      text: "It has one of these words",
      chips: ["price", "how much", "🔥"],
    },
    message:
      "Hi {name}. The olive linen shirt is Rp 289.000, in S to XL. Which size are you?",
    also: {
      icon: "solar:chat-round-line-linear",
      text: "Reply “Sent you a message” under the comment",
    },
  },
  {
    title: "A message comes in at night",
    when: {
      icon: "solar:moon-linear",
      text: "A message comes in",
      on: ["whatsapp", "instagram", "tiktok", "email"],
    },
    only: {
      text: "It is outside opening hours",
      chips: ["Mon to Sat", "09:00 to 18:00"],
    },
    message:
      "We open at 9, {name}. Leave your order number and you are first in line.",
    also: { icon: "solar:sparkles-linear", text: "Hand the chat to the AI" },
  },
  {
    title: "A first message arrives",
    when: {
      icon: "solar:chat-round-dots-linear",
      text: "Someone writes for the first time",
      on: ["whatsapp", "instagram"],
    },
    message: "Welcome to Senja, {name}. Ask us about sizes, stock or delivery.",
    also: { icon: "solar:tag-linear", text: "Tag them “new”" },
  },
  {
    title: "You miss a call",
    when: {
      icon: "solar:call-cancel-linear",
      text: "A call is missed",
      on: ["whatsapp"],
    },
    message: "Sorry we missed you, {name}. Write here and we answer.",
    also: {
      icon: "solar:user-rounded-linear",
      text: "Give the chat to Maya",
    },
  },
  {
    title: "A contact reaches a stage",
    when: {
      icon: "solar:users-group-rounded-linear",
      text: "A contact reaches a stage",
      on: ["whatsapp", "instagram"],
    },
    only: { text: "The stage is", chips: ["Paid"] },
    message:
      "Thank you, {name}. We pack your order today and send the tracking number here.",
    also: { icon: "solar:tag-linear", text: "Tag them “customer”" },
  },
];

export function Automations() {
  const [picked, setPicked] = useState(0);
  const rule = RULES[picked]!;
  return (
    <section id="automations" className="wrap pt-28 md:pt-44">
      <h2 className="type-section">
        <span className="block">Say it once.</span> It happens every time.
      </h2>
      <div className="mt-12 grid grid-cols-1 gap-x-16 gap-y-8 md:mt-16 lg:grid-cols-[25rem_1fr]">
        <div
          role="group"
          aria-label="Examples"
          className="flex flex-col items-start lg:py-6"
        >
          {RULES.map(({ title }, i) => (
            <button
              key={title}
              type="button"
              aria-pressed={i === picked}
              onClick={() => setPicked(i)}
              className={clsx(
                "type-part rounded-md py-2 text-left transition-colors duration-150 lg:py-2.5",
                i === picked
                  ? "text-foreground"
                  : "text-subtle-foreground hover:text-foreground",
              )}
            >
              {title}
            </button>
          ))}
        </div>

        <div
          aria-live="polite"
          className="texture-dots bg-rail grid items-center rounded-[1.25rem] px-4 py-10 sm:px-10 lg:min-h-[35rem]"
        >
          <ol key={picked} className="mx-auto w-full max-w-[30rem]">
            <Step label="When">
              <span className="flex items-center gap-2.5 font-medium">
                <Icon name={rule.when.icon} />
                {rule.when.text}
              </span>
              <span aria-hidden className="ml-auto flex gap-1.5 pl-3">
                {rule.when.on.map((channel) => (
                  <Icon
                    key={channel}
                    name={LOGO[channel]}
                    className="size-4.5"
                  />
                ))}
              </span>
            </Step>
            {rule.only ? (
              <Step label="If" delay={90}>
                <span className="font-medium">{rule.only.text}</span>
                <span className="flex flex-wrap gap-1.5">
                  {rule.only.chips.map((chip) => (
                    <span
                      key={chip}
                      className="bg-muted rounded-md px-2 py-0.5 text-sm"
                    >
                      {chip}
                    </span>
                  ))}
                </span>
              </Step>
            ) : null}
            <Step label="Then" delay={rule.only ? 180 : 90} isLast>
              <span className="bg-brand-soft w-full rounded-2xl px-3.5 py-2.5 leading-snug">
                {rule.message.split("{name}").map((part, i) => (
                  <span key={i}>
                    {i > 0 ? (
                      <span className="bg-foreground/[0.08] rounded px-1 font-medium">
                        name
                      </span>
                    ) : null}
                    {part}
                  </span>
                ))}
              </span>
              <span className="flex items-center gap-2.5">
                <Icon
                  name={rule.also.icon}
                  className="text-muted-foreground size-4.5"
                />
                {rule.also.text}
              </span>
            </Step>
          </ol>
        </div>
      </div>
    </section>
  );
}

function Step({
  label,
  delay = 0,
  isLast = false,
  children,
}: {
  label: string;
  delay?: number;
  isLast?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="arrive" style={{ animationDelay: `${delay}ms` }}>
      <div className="bg-card shadow-float rounded-2xl p-4 text-[0.9375rem] sm:p-5">
        <p className="text-muted-foreground text-[0.8125rem] font-medium">
          {label}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-3">
          {children}
        </div>
      </div>
      {isLast ? null : (
        <span aria-hidden className="bg-foreground/25 mx-auto block h-7 w-px" />
      )}
    </li>
  );
}
