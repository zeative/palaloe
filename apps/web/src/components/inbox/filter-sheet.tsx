"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  ContactLabelBadge,
  contactLabelName,
} from "@/components/contact-label-badge";
import type { TChat } from "@/services/inbox";

// Filters run client-side over the loaded pages.

export type ActivityRange = "any" | "today" | "7d" | "30d";

export type ConversationFilters = {
  activity: ActivityRange;
  labels: string[];
  lastMessageFailed: boolean;
};

export const EMPTY_FILTERS: ConversationFilters = {
  activity: "any",
  labels: [],
  lastMessageFailed: false,
};

const NO_LABEL = "__none__";

const ACTIVITY_OPTIONS: { value: ActivityRange; label: string }[] = [
  { value: "any", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

const LIFECYCLE_OPTIONS = [
  "NEW_LEAD",
  "IN_CONTACT",
  "CALL_BOOKED",
  "CALL_FINISHED",
  "CALL_CANCELED",
  "WON",
  "LOST",
];

export function countActiveFilters(f: ConversationFilters) {
  return (
    (f.activity !== "any" ? 1 : 0) +
    f.labels.length +
    (f.lastMessageFailed ? 1 : 0)
  );
}

function activitySince(range: ActivityRange): number | null {
  if (range === "any") return null;
  const now = new Date();
  if (range === "today")
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return now.getTime() - (range === "7d" ? 7 : 30) * 24 * 60 * 60 * 1000;
}

export function applyConversationFilters(
  conversations: TChat[],
  f: ConversationFilters,
) {
  if (countActiveFilters(f) === 0) return conversations;
  const since = activitySince(f.activity);
  return conversations.filter((c) => {
    const last = c.messages?.[0];
    if (since !== null) {
      const at = Date.parse(c.lastMessageAt || last?.createdAt || "");
      if (!(at >= since)) return false;
    }
    if (f.labels.length > 0 && !f.labels.includes(c.contact?.label || NO_LABEL))
      return false;
    if (
      f.lastMessageFailed &&
      !(last && last.sender !== "USER" && last.deliveryStatus === "FAILED")
    )
      return false;
    return true;
  });
}

type Chip = {
  key: string;
  label: string;
  remove: (f: ConversationFilters) => ConversationFilters;
};

function chipsFor(f: ConversationFilters): Chip[] {
  const chips: Chip[] = [];
  if (f.activity !== "any") {
    chips.push({
      key: "activity",
      label:
        ACTIVITY_OPTIONS.find((o) => o.value === f.activity)?.label ??
        f.activity,
      remove: (v) => ({ ...v, activity: "any" }),
    });
  }
  for (const l of f.labels) {
    chips.push({
      key: `label-${l}`,
      label: l === NO_LABEL ? "No stage" : contactLabelName(l),
      remove: (v) => ({ ...v, labels: v.labels.filter((x) => x !== l) }),
    });
  }
  if (f.lastMessageFailed) {
    chips.push({
      key: "failed",
      label: "Failed to send",
      remove: (v) => ({ ...v, lastMessageFailed: false }),
    });
  }
  return chips;
}

export function ActiveFilterChips({
  value,
  onChange,
}: {
  value: ConversationFilters;
  onChange: (next: ConversationFilters) => void;
}) {
  const chips = chipsFor(value);
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <span
          key={chip.key}
          className="bg-sidebar-accent inline-flex h-6 items-center gap-1 rounded-md pr-1 pl-2 text-xs font-medium"
        >
          {chip.label}
          <button
            type="button"
            onClick={() => onChange(chip.remove(value))}
            aria-label={`Remove filter: ${chip.label}`}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 grid size-4 place-items-center rounded-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            <Icon icon="solar:close-linear" className="h-3 w-3" aria-hidden />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={() => onChange(EMPTY_FILTERS)}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 h-6 rounded-md px-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        Clear all
      </button>
    </div>
  );
}

type FilterSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value?: ConversationFilters;
  onApply?: (next: ConversationFilters) => void;
};

export function FilterSheet({
  open,
  onOpenChange,
  value = EMPTY_FILTERS,
  onApply,
}: FilterSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        aria-describedby={undefined}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-xs"
      >
        {/* Remounts on every open, so the draft always starts from the applied filters */}
        <FilterForm
          initial={value}
          onSubmit={(next) => {
            onApply?.(next);
            onOpenChange(false);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

function CheckRow({
  id,
  checked,
  onChange,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label
      htmlFor={id}
      className="hover:bg-accent/60 -mx-2 flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm transition-colors"
    >
      <Checkbox
        id={id}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  );
}

function FilterForm({
  initial,
  onSubmit,
}: {
  initial: ConversationFilters;
  onSubmit: (next: ConversationFilters) => void;
}) {
  const [draft, setDraft] = useState<ConversationFilters>(initial);
  const nothing =
    countActiveFilters(draft) === 0 && countActiveFilters(initial) === 0;

  return (
    <>
      <SheetHeader className="h-12 shrink-0 justify-center border-b px-5">
        <SheetTitle className="text-sm">Filters</SheetTitle>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="filter-activity">Last message</Label>
          <Select
            value={draft.activity}
            onValueChange={(v) =>
              setDraft((d) => ({ ...d, activity: v as ActivityRange }))
            }
          >
            <SelectTrigger id="filter-activity">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACTIVITY_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Stage</legend>
          {[...LIFECYCLE_OPTIONS, NO_LABEL].map((label) => (
            <CheckRow
              key={label}
              id={`filter-label-${label}`}
              checked={draft.labels.includes(label)}
              onChange={(on) =>
                setDraft((d) => ({
                  ...d,
                  labels: on
                    ? [...d.labels, label]
                    : d.labels.filter((other) => other !== label),
                }))
              }
            >
              {label === NO_LABEL ? (
                <span className="text-muted-foreground">No stage</span>
              ) : (
                <ContactLabelBadge label={label} />
              )}
            </CheckRow>
          ))}
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Delivery</legend>
          <CheckRow
            id="filter-failed"
            checked={draft.lastMessageFailed}
            onChange={(on) =>
              setDraft((d) => ({ ...d, lastMessageFailed: on }))
            }
          >
            Last reply failed
          </CheckRow>
        </fieldset>
      </div>

      <footer className="flex items-center justify-between border-t px-5 py-3">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3"
          onClick={() => onSubmit(EMPTY_FILTERS)}
          disabled={nothing}
        >
          Clear
        </Button>
        <Button size="sm" onClick={() => onSubmit(draft)}>
          Apply
        </Button>
      </footer>
    </>
  );
}
