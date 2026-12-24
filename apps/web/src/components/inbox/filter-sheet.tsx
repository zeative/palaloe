"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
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
import { cn } from "@/utils/classname";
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
      label: l === NO_LABEL ? "No label" : contactLabelName(l),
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
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/70 grid size-4 place-items-center rounded-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            <Icon icon="lucide:x" className="h-3 w-3" aria-hidden />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={() => onChange(EMPTY_FILTERS)}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/70 h-6 rounded-md px-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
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
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md">
        {/* Remounts on every open, so the draft always starts from the applied filters */}
        <FilterForm
          initial={value}
          onCancel={() => onOpenChange(false)}
          onSubmit={(next) => {
            onApply?.(next);
            onOpenChange(false);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

function FilterForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial: ConversationFilters;
  onSubmit: (next: ConversationFilters) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ConversationFilters>(initial);
  const draftCount = countActiveFilters(draft);

  const toggleLabel = (l: string) =>
    setDraft((d) => ({
      ...d,
      labels: d.labels.includes(l)
        ? d.labels.filter((x) => x !== l)
        : [...d.labels, l],
    }));

  return (
    <>
      <SheetHeader className="border-border border-b px-6 pt-6 pr-12 pb-4 text-left">
        <SheetTitle>Filters</SheetTitle>
        <SheetDescription>
          Narrows the chats already loaded in the list. Scroll the list to load
          more.
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-6 px-6 py-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="filter-activity" className="text-sm font-medium">
            Last activity
          </Label>
          <Select
            value={draft.activity}
            onValueChange={(v) =>
              setDraft((d) => ({ ...d, activity: v as ActivityRange }))
            }
          >
            <SelectTrigger id="filter-activity" className="w-full">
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

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Lifecycle</legend>
          <div className="border-border flex flex-col rounded-lg border">
            {[...LIFECYCLE_OPTIONS, NO_LABEL].map((l) => {
              const id = `filter-label-${l}`;
              const checked = draft.labels.includes(l);
              return (
                <label
                  key={l}
                  htmlFor={id}
                  className={cn(
                    "border-border hover:bg-muted/50 flex cursor-pointer items-center gap-3 border-b px-3 py-2 transition-colors last:border-b-0",
                    checked && "bg-accent",
                  )}
                >
                  <Checkbox
                    id={id}
                    checked={checked}
                    onChange={() => toggleLabel(l)}
                    className="accent-primary"
                  />
                  {l === NO_LABEL ? (
                    <span className="text-muted-foreground text-sm">
                      No label
                    </span>
                  ) : (
                    <ContactLabelBadge label={l} />
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Delivery</legend>
          <label
            htmlFor="filter-failed"
            className="border-border hover:bg-muted/50 flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors"
          >
            <Checkbox
              id="filter-failed"
              checked={draft.lastMessageFailed}
              onChange={(e) =>
                setDraft((d) => ({ ...d, lastMessageFailed: e.target.checked }))
              }
              className="accent-primary mt-0.5"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">
                Last message failed to send
              </span>
              <span className="text-muted-foreground text-xs">
                Chats whose latest outgoing message didn&apos;t go through.
              </span>
            </span>
          </label>
        </fieldset>
      </div>

      <div className="border-border bg-background sticky bottom-0 mt-auto flex items-center justify-between gap-2 border-t px-6 py-3">
        <Button
          variant="ghost"
          onClick={() => onSubmit(EMPTY_FILTERS)}
          disabled={draftCount === 0 && countActiveFilters(initial) === 0}
        >
          Reset
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => onSubmit(draft)}>
            Apply{draftCount > 0 ? ` (${draftCount})` : ""}
          </Button>
        </div>
      </div>
    </>
  );
}
