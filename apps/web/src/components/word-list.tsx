"use client";

import { COLOURS, type TColour } from "@palaloe/contracts";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Icon } from "@/components/icon";
import { Dot } from "@/components/labels";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { t } from "@/i18n";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { FILL } from "@/utils/colours";
import { nf } from "@/utils/format";

/**
 * Words of the shop's own, such as its stages, tags and fields: named, coloured,
 * ordered and thrown away where they stand.
 */

export type TWord = {
  id: string;
  name: string;
  colour?: TColour | null;
  /** How many have it. */
  count?: number;
};

/** The first colour nobody has yet. */
export const nextColour = (used: readonly (TColour | null | undefined)[]) =>
  COLOURS.find((colour) => !used.includes(colour)) ??
  COLOURS[used.length % COLOURS.length];

export function WordList<T extends TWord>({
  words,
  mark,
  side,
  canClear,
  onOrder,
  onChange,
  onRemove,
  loses,
  countTitle,
  children,
}: {
  words: T[];
  /** Instead of its colour. */
  mark?: (word: T) => React.ReactNode;
  /** Between its name and its count. */
  side?: (word: T) => React.ReactNode;
  /** It may go without a colour. */
  canClear?: boolean;
  /** Their ids as they are to be. Left out, they have no order. */
  onOrder?: (ids: string[]) => void;
  onChange: (word: T, next: { name: string; colour: TColour | null }) => void;
  onRemove: (word: T) => Promise<unknown>;
  /** What goes along with it, to ask first; null when nobody loses anything. */
  loses: (word: T) => string | null;
  countTitle?: (count: number) => string;
  /** How to add one. */
  children?: React.ReactNode;
}) {
  const [removing, setRemoving] = useState<T | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  /** While one is being dragged: which, and the order so far. */
  const [drag, setDrag] = useState<{ id: string; ids: string[] } | null>(null);
  const shown = drag
    ? words.toSorted((a, b) => drag.ids.indexOf(a.id) - drag.ids.indexOf(b.id))
    : words;
  const moved = (id: string, to: number) => {
    const ids = shown.map((word) => word.id).filter((one) => one !== id);
    ids.splice(Math.max(0, to), 0, id);
    return ids;
  };

  // Followed on the window: the row under the finger moves as it is dragged.
  const list = useRef<HTMLUListElement>(null);
  const order = useRef(onOrder);
  useEffect(() => {
    order.current = onOrder;
  });
  useEffect(() => {
    if (!drag) return;
    const onMove = (event: PointerEvent) => {
      const rows = [...(list.current?.children ?? [])];
      const under = rows.findIndex(
        (row) => event.clientY < row.getBoundingClientRect().bottom,
      );
      const to = under < 0 ? rows.length - 1 : under;
      if (drag.ids[to] === drag.id) return;
      const ids = drag.ids.filter((id) => id !== drag.id);
      ids.splice(to, 0, drag.id);
      setDrag({ id: drag.id, ids });
    };
    const onDrop = () => {
      order.current?.(drag.ids);
      setDrag(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onDrop);
    window.addEventListener("pointercancel", onDrop);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onDrop);
      window.removeEventListener("pointercancel", onDrop);
    };
  }, [drag]);

  const remove = (word: T) => {
    // Nobody loses anything: nothing to ask.
    if (loses(word) === null) void onRemove(word).catch(() => undefined);
    else setRemoving(word);
  };

  return (
    <>
      <ul ref={list} className="flex flex-col">
        {shown.map((word, i) => (
          <li key={word.id}>
            <Row
              word={word}
              mark={mark?.(word)}
              side={side?.(word)}
              countTitle={countTitle}
              canClear={canClear}
              isDragged={drag?.id === word.id}
              handle={
                onOrder && {
                  onGrab: () =>
                    setDrag({ id: word.id, ids: words.map(({ id }) => id) }),
                  onMove: (by) => onOrder(moved(word.id, i + by)),
                }
              }
              onChange={(next) => onChange(word, next)}
              onRemove={() => remove(word)}
            />
          </li>
        ))}
      </ul>
      {children}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && !isRemoving && setRemoving(null)}
        title={t("Delete {name}?", { name: removing?.name })}
        description={removing ? loses(removing) : null}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={isRemoving}
        onConfirm={async () => {
          if (!removing) return;
          setIsRemoving(true);
          await onRemove(removing).catch(() => undefined);
          setIsRemoving(false);
          setRemoving(null);
        }}
      />
    </>
  );
}

function Row({
  word: { name, colour = null, count = 0 },
  mark,
  side,
  countTitle,
  canClear,
  handle,
  isDragged,
  onChange,
  onRemove,
}: {
  word: TWord;
  mark?: React.ReactNode;
  side?: React.ReactNode;
  countTitle?: (count: number) => string;
  canClear?: boolean;
  handle?: {
    onGrab: () => void;
    onMove: (by: -1 | 1) => void;
  };
  isDragged?: boolean;
  onChange: (next: { name: string; colour: TColour | null }) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const canEdit = useCanEdit();
  if (!canEdit)
    return (
      <div className="touch:h-12 flex h-10 items-center gap-3">
        {mark ?? <Dot colour={colour} className="touch:size-4 size-3" />}
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {name}
        </span>
        {side}
        <span className="text-subtle-foreground text-xs tabular-nums">
          {count > 0 ? nf.format(count) : null}
        </span>
      </div>
    );
  const keep = () => {
    const next = draft?.trim();
    if (next && next !== name) onChange({ name: next, colour });
    setDraft(null);
  };
  return (
    <div
      className={cn(
        "group hover:bg-accent/50 focus-within:bg-accent/50 touch:h-12 -mx-2 flex h-10 items-center gap-1 rounded-lg px-2 transition-colors",
        isDragged && "bg-accent",
      )}
    >
      {handle ? (
        <button
          type="button"
          aria-label={t("Move {name}", { name })}
          title={t("Drag, or use the arrow keys")}
          onPointerDown={(event) => event.button === 0 && handle.onGrab()}
          onKeyDown={(event) => {
            const by =
              event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
            if (!by) return;
            event.preventDefault();
            handle.onMove(by);
          }}
          className="text-subtle-foreground hover:text-foreground focus-visible:ring-ring/50 touch:size-10 touch:-ml-2 -ml-1 grid size-6 cursor-grab touch-none place-items-center rounded-md select-none focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing"
        >
          <Icon
            icon="solar:hamburger-menu-linear"
            className="touch:size-5 size-3.5"
            aria-hidden
          />
        </button>
      ) : null}
      {mark ?? (
        <ColourButton
          name={name}
          colour={colour}
          canClear={canClear}
          onChange={(next) => onChange({ name, colour: next })}
        />
      )}
      <input
        value={draft ?? name}
        maxLength={40}
        aria-label={t("Name of {name}", { name })}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={keep}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(null);
        }}
        className="focus-visible:ring-ring/50 touch:h-10 h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
      />
      {side}
      <span
        className="text-subtle-foreground px-1 text-xs tabular-nums"
        title={countTitle?.(count)}
      >
        {count > 0 ? nf.format(count) : null}
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t("Delete {name}", { name })}
        title={t("Delete")}
        onClick={onRemove}
        className="text-muted-foreground touch:opacity-100 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
      >
        <Icon icon="solar:trash-bin-minimalistic-linear" aria-hidden />
      </Button>
    </div>
  );
}

function ColourButton({
  name,
  colour,
  canClear,
  onChange,
}: {
  name: string;
  colour: TColour | null;
  canClear?: boolean;
  onChange: (colour: TColour | null) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("Colour of {name}", { name })}
          className="hover:bg-accent focus-visible:ring-ring/50 touch:size-10 grid size-7 shrink-0 place-items-center rounded-md focus-visible:ring-2 focus-visible:outline-none"
        >
          <Dot colour={colour} className="touch:size-4 size-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex w-auto gap-1 p-1.5 max-md:flex-wrap max-md:justify-center max-md:gap-2"
      >
        {[...(canClear ? [null] : []), ...COLOURS].map((one) => (
          <button
            key={one ?? "none"}
            type="button"
            aria-label={one ?? t("No colour")}
            aria-pressed={one === colour}
            onClick={() => onChange(one)}
            className={cn(
              "focus-visible:ring-ring/50 touch:size-12 grid size-7 place-items-center rounded-md focus-visible:ring-2 focus-visible:outline-none",
              one === colour && "ring-foreground ring-1",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "touch:size-8 size-4 rounded-full",
                one ? FILL[one] : "border-subtle-foreground border",
              )}
            />
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** The line at the end of a list, to write the next one on. */
export function AddWord({
  label,
  onAdd,
  isReady = true,
  children,
}: {
  label: string;
  onAdd: (name: string) => Promise<unknown>;
  /** What else it needs is there. */
  isReady?: boolean;
  /** What else it needs, once it has a name. */
  children?: React.ReactNode;
}) {
  const [name, setName] = useState("");
  const canEdit = useCanEdit();
  if (!canEdit) return null;
  return (
    <form
      className="touch:min-h-12 touch:gap-3 -mx-2 mt-1 flex min-h-10 flex-wrap items-center gap-2 px-2"
      onSubmit={(event) => {
        event.preventDefault();
        const next = name.trim();
        if (!next || !isReady) return;
        void onAdd(next).then(
          () => setName(""),
          () => undefined,
        );
      }}
    >
      <Icon
        icon="solar:add-linear"
        className="text-subtle-foreground size-4 shrink-0"
        aria-hidden
      />
      <input
        value={name}
        maxLength={40}
        aria-label={label}
        placeholder={label}
        onChange={(event) => setName(event.target.value)}
        className="placeholder:text-subtle-foreground touch:h-11 h-9 min-w-32 flex-1 bg-transparent text-sm outline-none"
      />
      {name.trim() ? (
        <>
          {children}
          <Button type="submit" size="xs" variant="outline" disabled={!isReady}>
            {t("Add")}
          </Button>
        </>
      ) : null}
    </form>
  );
}
