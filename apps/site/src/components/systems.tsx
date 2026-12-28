"use client";

import { clsx } from "clsx";
import { useState } from "react";
import { DOCS } from "@/lib/links";
import { Icon } from "./icon";
import { Message } from "./message";

type TDoor = {
  /** What the visitor picks. */
  title: string;
  before: React.ReactNode;
  /** What goes over the wire: whose it is, and what it says. */
  wire: { from: "us" | "you"; line: string; body?: string }[];
  after: React.ReactNode;
};

/** Something that is not said in a chat: a line with a sign before it. */
const Fact = ({
  icon,
  tone,
  children,
}: {
  icon: string;
  tone?: string;
  children: React.ReactNode;
}) => (
  <p className="bg-card shadow-float mx-auto flex w-fit items-center gap-2.5 rounded-2xl px-4 py-3 font-medium">
    <Icon name={icon} className={clsx("size-5 shrink-0", tone)} />
    <span>{children}</span>
  </p>
);

const DOORS: TDoor[] = [
  {
    title: "The AI asks your system",
    before: (
      <Message by="them" isLarge className="[&>div]:bg-card">
        Am I still a member? A-102
      </Message>
    ),
    wire: [
      {
        from: "us",
        line: "check_membership",
        body: '{ "member_number": "A-102" }\nfrom +62 812-3456-7890',
      },
      {
        from: "you",
        line: "200",
        body: '{ "plan": "Gold", "until": "1 March" }',
      },
    ],
    after: (
      <Message by="ai" isLarge>
        Yes, Sari! You are Gold until 1 March.
      </Message>
    ),
  },
  {
    title: "Your system checks replies",
    before: (
      <Message by="ai" isLarge>
        You will surely make 10% a month!
      </Message>
    ),
    wire: [
      { from: "us", line: "May this go out?" },
      {
        from: "you",
        line: "200",
        body: '{ "send": false, "reason": "Promises a profit" }',
      },
    ],
    after: (
      <Fact icon="solar:shield-cross-linear" tone="text-destructive">
        It never leaves. Maya takes the chat.
      </Fact>
    ),
  },
  {
    title: "Your system hears of it",
    before: (
      <Fact icon="solar:cup-star-linear">
        Won: 40 linen shirts, Rp 9,800,000
      </Fact>
    ),
    wire: [
      {
        from: "us",
        line: "deal.won",
        body: '{ "externalId": "INV-2041", "amount": 9800000 }',
      },
      { from: "you", line: "200" },
    ],
    after: <Fact icon="solar:check-circle-linear">It is in your books</Fact>,
  },
  {
    title: "Your system does it itself",
    before: <Fact icon="solar:box-linear">INV-2041 leaves the warehouse</Fact>,
    wire: [
      {
        from: "you",
        line: "POST /v1/messages",
        body: '{ "to": { "phone": "6281234567890" },\n  "template": { "name": "order_shipped" } }',
      },
      { from: "us", line: "201" },
    ],
    after: (
      <Message by="team" isLarge>
        Hi Sari, your order INV-2041 is on its way.
      </Message>
    ),
  },
  {
    title: "Claude and ChatGPT work in it",
    before: (
      <Message by="team" isLarge>
        Claude, who still waits for an answer?
      </Message>
    ),
    wire: [
      {
        from: "you",
        line: "list_chats",
        body: '{ "isWaiting": true }',
      },
      {
        from: "us",
        line: "200",
        body: '{ "contact": { "name": "Sari" },\n  "lastMessage": "I need it before Saturday" }',
      },
    ],
    after: (
      <Message by="them" isLarge className="[&>div]:bg-card">
        Sari does. She got the wrong colour. Shall I send her this reply?
      </Message>
    ),
  },
];

/** What only one company needs, and how it stays with them. */
export function Systems() {
  const [picked, setPicked] = useState(0);
  const { before, wire, after } = DOORS[picked]!;
  return (
    <section id="systems" className="wrap pt-28 md:pt-44">
      <h2 className="type-section">
        <span className="block">Your rules stay yours.</span> Palaloe asks.
      </h2>
      <p className="type-lead text-muted-foreground mt-6 max-w-[38rem]">
        Five ways to connect a small service of your own, or Claude and ChatGPT.
        No fork, so every update still goes in with one press.
      </p>
      <div className="mt-12 grid grid-cols-1 gap-x-16 gap-y-8 md:mt-16 lg:grid-cols-[1fr_25rem]">
        <div
          aria-live="polite"
          className="texture-dots bg-rail grid items-center rounded-[1.25rem] px-4 py-10 max-lg:order-last sm:px-10 lg:min-h-[35rem]"
        >
          <div
            key={picked}
            className="mx-auto flex w-full max-w-[32rem] flex-col gap-6"
          >
            <div className="arrive">{before}</div>
            <ol
              className="arrive shadow-window flex flex-col gap-4 rounded-2xl bg-[#141416] p-5 font-mono text-[0.8125rem] leading-[1.6] text-[#ededef]"
              style={{ animationDelay: "90ms" }}
            >
              {wire.map(({ from, line, body }) => (
                <li key={from} className="flex gap-4">
                  <span className="w-14 shrink-0 text-[#a1a1a9]">
                    {from === "us" ? "Palaloe" : "You"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="text-brand block font-semibold">
                      {line}
                    </span>
                    {body ? (
                      <span className="block break-words whitespace-pre-wrap">
                        {body}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
            <div className="arrive" style={{ animationDelay: "180ms" }}>
              {after}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-start lg:py-6">
          <div
            role="group"
            aria-label="Examples"
            className="flex flex-col items-start"
          >
            {DOORS.map(({ title }, i) => (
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
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
            {[
              [DOCS.logic, "How it is done"],
              [DOCS.api, "The API"],
              [DOCS.apps, "AI apps"],
              [DOCS.example, "A service to start from"],
            ].map(([href, label]) => (
              <li key={href}>
                <a
                  href={href}
                  className="font-medium underline underline-offset-4"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
