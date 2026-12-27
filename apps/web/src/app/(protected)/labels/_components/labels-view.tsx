"use client";

import { COLOURS, type TColour } from "@palaloe/contracts";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { Dot } from "@/components/labels";
import { Page, Section } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useLabelActions, useLabels } from "@/services/labels";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { FILL } from "@/utils/colours";
import { nf, plural } from "@/utils/format";

type TRemoving = {
  name: string;
  contacts: number;
  run: () => Promise<unknown>;
};

/** The stages, in the order they come, and the tags. Each is changed where it is. */
export function LabelsView() {
  const { data: labels, isError, refetch } = useLabels();
  const actions = useLabelActions();
  const [removing, setRemoving] = useState<TRemoving | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  /** While one is being dragged: which, and the order so far. */
  const [drag, setDrag] = useState<{ id: string; ids: string[] } | null>(null);

  const remove = (one: TRemoving) => {
    // Nobody loses anything: nothing to ask.
    if (one.contacts === 0) void one.run().catch(() => undefined);
    else setRemoving(one);
  };
  const kept = labels?.stages ?? [];
  const stages = drag
    ? kept.toSorted((a, b) => drag.ids.indexOf(a.id) - drag.ids.indexOf(b.id))
    : kept;
  const tags = labels?.tags ?? [];
  const moved = (id: string, to: number) => {
    const ids = stages.map((stage) => stage.id).filter((one) => one !== id);
    ids.splice(Math.max(0, to), 0, id);
    return ids;
  };
  // Followed on the window: the row under the finger moves as it is dragged.
  const list = useRef<HTMLUListElement>(null);
  const order = actions.orderStages.mutate;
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
      order(drag.ids);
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
  }, [drag, order]);
  /** The first colour nobody has yet. */
  const nextColour = (used: (TColour | null)[]) =>
    COLOURS.find((colour) => !used.includes(colour)) ??
    COLOURS[used.length % COLOURS.length];

  return (
    <Page narrow>
      {isError && !labels ? (
        <ErrorState title="Couldn't load them" onRetry={() => void refetch()} />
      ) : !labels ? (
        <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
      ) : (
        <>
          <Section id="stages" title="Stages">
            <ul ref={list} className="flex flex-col">
              {stages.map(({ id, name, colour, contacts }, i) => (
                <li key={id}>
                  <Row
                    name={name}
                    colour={colour}
                    contacts={contacts}
                    isDragged={drag?.id === id}
                    handle={{
                      onGrab: () =>
                        setDrag({ id, ids: kept.map((stage) => stage.id) }),
                      onMove: (by) => order(moved(id, i + by)),
                    }}
                    onChange={(next) =>
                      actions.saveStage.mutate({
                        id,
                        name: next.name,
                        colour: next.colour ?? colour,
                      })
                    }
                    onRemove={() =>
                      remove({
                        name,
                        contacts,
                        run: () => actions.removeStage.mutateAsync(id),
                      })
                    }
                  />
                </li>
              ))}
            </ul>
            <Add
              label="Add a stage"
              onAdd={(name) =>
                actions.addStage.mutateAsync({
                  name,
                  colour: nextColour(stages.map((stage) => stage.colour)),
                })
              }
            />
          </Section>
          <Section id="tags" title="Tags">
            <ul className="flex flex-col">
              {tags.map(({ name, colour, contacts }) => (
                <li key={name}>
                  <Row
                    name={name}
                    colour={colour}
                    contacts={contacts}
                    canClear
                    onChange={(next) =>
                      actions.saveTag.mutate({ before: name, ...next })
                    }
                    onRemove={() =>
                      remove({
                        name,
                        contacts,
                        run: () => actions.removeTag.mutateAsync(name),
                      })
                    }
                  />
                </li>
              ))}
            </ul>
            <Add
              label="Add a tag"
              onAdd={(name) =>
                actions.addTag.mutateAsync({
                  name,
                  colour: nextColour(tags.map((tag) => tag.colour)),
                })
              }
            />
          </Section>
        </>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && !isRemoving && setRemoving(null)}
        title={`Delete ${removing?.name ?? ""}?`}
        description={`${plural(removing?.contacts ?? 0, "contact")} will lose it.`}
        confirmLabel="Delete"
        confirmVariant="destructive"
        isConfirming={isRemoving}
        onConfirm={async () => {
          setIsRemoving(true);
          await removing?.run().catch(() => undefined);
          setIsRemoving(false);
          setRemoving(null);
        }}
      />
    </Page>
  );
}

type TLook = { name: string; colour: TColour | null };

function Row({
  name,
  colour,
  contacts,
  canClear,
  handle,
  isDragged,
  onChange,
  onRemove,
}: TLook & {
  contacts: number;
  /** It may go without a colour. */
  canClear?: boolean;
  handle?: {
    onGrab: () => void;
    onMove: (by: -1 | 1) => void;
  };
  isDragged?: boolean;
  onChange: (next: TLook) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const canEdit = useCanEdit();
  if (!canEdit)
    return (
      <div className="touch:h-12 flex h-10 items-center gap-3">
        <Dot colour={colour} className="touch:size-4 size-3" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {name}
        </span>
        <span className="text-subtle-foreground text-xs tabular-nums">
          {contacts > 0 ? nf.format(contacts) : null}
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
          aria-label={`Move ${name}`}
          title="Drag, or use the arrow keys"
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
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Colour of ${name}`}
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
              aria-label={one ?? "No colour"}
              aria-pressed={one === colour}
              onClick={() => onChange({ name, colour: one })}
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
      <input
        value={draft ?? name}
        maxLength={40}
        aria-label={`Name of ${name}`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={keep}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(null);
        }}
        className="focus-visible:ring-ring/50 touch:h-10 h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
      />
      <span
        className="text-subtle-foreground px-1 text-xs tabular-nums"
        title={plural(contacts, "contact")}
      >
        {contacts > 0 ? nf.format(contacts) : null}
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Delete ${name}`}
        title="Delete"
        onClick={onRemove}
        className="text-muted-foreground touch:opacity-100 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
      >
        <Icon icon="solar:trash-bin-minimalistic-linear" aria-hidden />
      </Button>
    </div>
  );
}

function Add({
  label,
  onAdd,
}: {
  label: string;
  onAdd: (name: string) => Promise<unknown>;
}) {
  const [name, setName] = useState("");
  const canEdit = useCanEdit();
  if (!canEdit) return null;
  return (
    <form
      className="touch:h-12 touch:gap-3 -mx-2 mt-1 flex h-10 items-center gap-2 px-2"
      onSubmit={(event) => {
        event.preventDefault();
        const next = name.trim();
        if (!next) return;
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
        className="placeholder:text-subtle-foreground h-full min-w-0 flex-1 bg-transparent text-sm outline-none"
      />
      {name.trim() ? (
        <Button type="submit" size="xs" variant="outline">
          Add
        </Button>
      ) : null}
    </form>
  );
}
