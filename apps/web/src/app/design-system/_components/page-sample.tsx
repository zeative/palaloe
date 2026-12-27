"use client";

import { AgentFace } from "@/components/agent-face";
import { PeopleDots } from "@/components/campaigns/shared";
import { Icon } from "@/components/icon";
import { Status, type TStatusShape } from "@/components/status";
import { MessageBubble } from "@/components/templates/preview";
import { Button } from "@/components/ui/button";

const CAMPAIGNS: {
  name: string;
  shape: TStatusShape;
  label: string;
  people: number;
  /** Read, delivered, sent, failed. */
  parts: [number, number, number, number];
}[] = [
  {
    name: "December sale",
    shape: "running",
    label: "Sending",
    people: 90,
    parts: [30, 12, 6, 0],
  },
  {
    name: "Back in stock",
    shape: "done",
    label: "Sent",
    people: 46,
    parts: [31, 9, 3, 3],
  },
  {
    name: "New year hours",
    shape: "draft",
    label: "Draft",
    people: 24,
    parts: [0, 0, 0, 0],
  },
];

/** A page and the shapes things take on it, with made-up things. */
export function PageSample() {
  return (
    <div className="bg-sidebar rounded-xl p-2">
      <div className="bg-background shadow-panel overflow-hidden rounded-xl pb-6">
        <div className="flex h-14 items-center justify-between px-(--gutter)">
          <span className="font-display text-[1.1875rem] font-bold tracking-[-0.02em]">
            Campaigns
            <span className="text-subtle-foreground ml-2 font-sans text-sm font-normal tracking-normal">
              {CAMPAIGNS.length}
            </span>
          </span>
          <Button size="sm">
            <Icon icon="solar:add-linear" aria-hidden />
            New campaign
          </Button>
        </div>
        <ul className="px-(--gutter)">
          {CAMPAIGNS.map(({ name, shape, label, people, parts }) => (
            <li
              key={name}
              className="grid items-center gap-x-10 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_22rem]"
            >
              <span className="flex flex-col gap-1">
                <span className="font-display text-[1.0625rem] font-bold tracking-[-0.02em]">
                  {name}
                </span>
                <Status shape={shape}>{label}</Status>
              </span>
              <PeopleDots
                campaign={{
                  totalRecipients: people,
                  readCount: parts[0],
                  deliveredCount: parts[1],
                  sentCount: parts[2],
                  failedCount: parts[3],
                  skippedCount: 0,
                }}
              />
            </li>
          ))}
        </ul>
        <div className="mt-6 grid gap-8 px-(--gutter) sm:grid-cols-3">
          <div className="flex items-end gap-3">
            <AgentFace seed="a" size={56} />
            <AgentFace seed="b" size={56} />
            <AgentFace seed="c" size={56} on={false} />
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="bg-muted self-start rounded-2xl rounded-bl-md px-3.5 py-2 text-sm font-medium">
              Can I pay with QRIS?
            </p>
            <p className="bg-brand-soft self-end rounded-2xl rounded-br-md px-3.5 py-2 text-sm">
              Yes, at checkout.
            </p>
          </div>
          <MessageBubble
            channel="whatsapp"
            body="Hi {{name}}, it's back in {{size}}."
          />
        </div>
      </div>
    </div>
  );
}
