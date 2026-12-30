"use client";

import type { TDeal, TDealBoard, TDealColumn } from "@palaloe/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icon";
import { Dot } from "@/components/labels";
import { RowMenu } from "@/components/list";
import { Amount, DealCard, DealMoves } from "@/components/records/deals";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import { useDealActions, useDeals } from "@/services/deals";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";

/** Which slip is in the hand, where it was taken, and what it is over. */
type THeld = {
  deal: TDeal;
  width: number;
  /** From its own corner to the pointer. */
  dx: number;
  dy: number;
  x: number;
  y: number;
  over: string | null;
};
/** So far it goes before it is dragged and not pressed. */
const SLOP = 5;
/** A finger rests this long on one to take it: otherwise it scrolls. */
const HOLD_MS = 220;
const EDGE = 56;

/** Every open deal at its stage. A slip is dragged along, or moved from its menu. */
export function Board({
  board,
  query,
  onAdd,
  onLost,
}: {
  board: TDealBoard | undefined;
  /** What the board is narrowed to. */
  query: { search?: string; who?: string };
  onAdd: (stageId: string) => void;
  onLost: (deal: TDeal) => void;
}) {
  const router = useRouter();
  const canEdit = useCanEdit();
  const { change } = useDealActions();
  const scroller = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<THeld | null>(null);
  const wasDragged = useRef(false);

  const drop = ({ deal, over }: THeld) => {
    if (!over || over === deal.stageId) return;
    if (over === "won") change.mutate({ id: deal.id, status: "won" });
    else if (over === "lost") onLost(deal);
    else change.mutate({ id: deal.id, stageId: over });
  };

  /** From the press on: a drag, a scroll, or nothing but a press. */
  const grab = (deal: TDeal, event: React.PointerEvent<HTMLElement>) => {
    wasDragged.current = false;
    if (!canEdit || event.button !== 0) return;
    const card = event.currentTarget;
    const box = card.getBoundingClientRect();
    const isTouch = event.pointerType !== "mouse";
    const from = { x: event.clientX, y: event.clientY };
    let now: THeld | null = null;
    let frame = 0;

    const take = (x: number, y: number) => {
      wasDragged.current = true;
      now = {
        deal,
        width: box.width,
        dx: from.x - box.left,
        dy: from.y - box.top,
        x,
        y,
        over: deal.stageId,
      };
      setHeld(now);
      if (isTouch) navigator.vibrate?.(8);
      follow();
    };
    const timer = isTouch
      ? setTimeout(() => take(from.x, from.y), HOLD_MS)
      : undefined;
    /** Near an edge the board goes along. */
    const follow = () => {
      const view = scroller.current;
      if (now && view) {
        const { left, right } = view.getBoundingClientRect();
        const by = now.x > right - EDGE ? 1 : now.x < left + EDGE ? -1 : 0;
        view.scrollLeft += by * 12;
      }
      frame = requestAnimationFrame(follow);
    };
    const onMove = (move: PointerEvent) => {
      const { clientX: x, clientY: y } = move;
      if (!now) {
        if (Math.hypot(x - from.x, y - from.y) < SLOP) return;
        // A finger that moves before it has rested is scrolling.
        if (isTouch) stop();
        else take(x, y);
        return;
      }
      const target = document
        .elementsFromPoint(x, y)
        .map((one) => one.closest<HTMLElement>("[data-drop]"))
        .find(Boolean);
      now = { ...now, x, y, over: target?.dataset.drop ?? null };
      setHeld(now);
    };
    const onTouch = (touch: TouchEvent) => {
      // The page would scroll under what is being carried.
      if (now) touch.preventDefault();
    };
    const stop = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchmove", onTouch);
      setHeld(null);
    };
    const onUp = () => {
      if (now) drop(now);
      stop();
    };
    const onCancel = () => stop();
    const onKey = (key: KeyboardEvent) => key.key === "Escape" && stop();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("touchmove", onTouch, { passive: false });
  };

  // Nothing is marked or selected while a slip is carried over it.
  const isHeld = held !== null;
  useEffect(() => {
    if (!isHeld) return;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";
    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [isHeld]);

  if (!board)
    return (
      <div aria-busy="true" className="flex gap-3 px-(--gutter) py-3">
        {[3, 2, 4, 1].map((count, i) => (
          <div key={i} className="flex w-68 shrink-0 flex-col gap-2">
            <Skeleton className="h-6 w-24" />
            {Array.from({ length: count }, (_, j) => (
              <Skeleton key={j} className="h-24 w-full rounded-lg" />
            ))}
          </div>
        ))}
      </div>
    );

  return (
    <div
      ref={scroller}
      className="custom-scrollbar flex min-h-0 flex-1 gap-2 overflow-x-auto px-[calc(var(--gutter)-0.375rem)] pt-1 pb-3 max-md:snap-x max-md:snap-mandatory max-md:scroll-px-3"
    >
      {board.columns.map((column) => (
        <Column
          key={column.id}
          column={column}
          query={query}
          isOver={isHeld && held.over === column.id}
          heldId={held?.deal.id}
          onAdd={canEdit ? () => onAdd(column.id) : undefined}
          onGrab={grab}
          onOpen={(deal) => {
            // Letting go of one after carrying it is no press.
            if (!wasDragged.current) router.push(`/deals/${deal.id}`);
          }}
          onLost={onLost}
        />
      ))}
      {held ? <Held held={held} /> : null}
    </div>
  );
}

function Column({
  column,
  query,
  isOver,
  heldId,
  onAdd,
  onGrab,
  onOpen,
  onLost,
}: {
  column: TDealColumn;
  query: { search?: string; who?: string };
  isOver: boolean;
  heldId?: string;
  onAdd?: () => void;
  onGrab: (deal: TDeal, event: React.PointerEvent<HTMLElement>) => void;
  onOpen: (deal: TDeal) => void;
  onLost: (deal: TDeal) => void;
}) {
  const { id, name, colour, count, amount } = column;
  const [isWhole, setIsWhole] = useState(false);
  // What is past the first ones is asked for when someone wants to see it.
  const all = useDeals({ status: "open", stageId: id, ...query }, isWhole);
  const deals =
    isWhole && all.data
      ? all.data.pages.flatMap(({ entries }) => entries)
      : column.deals;
  return (
    <section
      aria-label={name}
      data-drop={id}
      className={cn(
        "flex w-68 shrink-0 flex-col rounded-xl p-1.5 transition-colors duration-(--duration-fast) max-md:w-[82vw] max-md:snap-start md:min-h-0",
        isOver && "bg-accent",
      )}
    >
      <header className="flex h-8 shrink-0 items-center gap-2 px-1.5 text-sm">
        <Dot colour={colour} />
        <h2 className="truncate font-semibold">{name}</h2>
        {count > 0 ? (
          <span className="text-subtle-foreground tabular-nums">
            {nf.format(count)}
          </span>
        ) : null}
        <span className="flex-1" />
        {amount > 0 ? (
          <Amount
            value={amount}
            className="text-muted-foreground truncate text-xs"
          />
        ) : null}
      </header>
      <ul className="custom-scrollbar flex min-h-24 flex-1 flex-col gap-1.5 md:-mx-1 md:overflow-y-auto md:px-1 md:py-1">
        {deals.map((deal) => (
          <li key={deal.id} className="group/row relative">
            <button
              type="button"
              onPointerDown={(event) => onGrab(deal, event)}
              onClick={() => onOpen(deal)}
              onContextMenu={(event) => {
                // Held with a finger it is picked up, not asked about.
                if ((event.nativeEvent as PointerEvent).pointerType === "touch")
                  event.preventDefault();
              }}
              className={cn(
                "bg-card shadow-key ring-border hover:ring-input focus-visible:ring-ring/50 flex w-full touch-manipulation flex-col items-stretch gap-1.5 rounded-lg px-3 py-2.5 text-left ring-1 transition-shadow select-none focus-visible:ring-2 focus-visible:outline-none",
                heldId === deal.id && "opacity-35",
              )}
            >
              <DealCard deal={deal} />
            </button>
            <span className="bg-card touch:hidden absolute top-1.5 right-1.5 rounded-md opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-data-[state=open]:opacity-100">
              <RowMenu label={t("Move {name}", { name: deal.name })}>
                <DealMoves deal={deal} onLost={() => onLost(deal)} />
              </RowMenu>
            </span>
          </li>
        ))}
        {count > deals.length ? (
          <li>
            <button
              type="button"
              onClick={() =>
                isWhole ? void all.fetchNextPage() : setIsWhole(true)
              }
              className="text-muted-foreground hover:bg-accent hover:text-foreground h-8 w-full rounded-md text-xs font-medium"
            >
              {t("{n} more", { n: count - deals.length })}
            </button>
          </li>
        ) : null}
        {onAdd ? (
          <li>
            <button
              type="button"
              onClick={onAdd}
              className="text-subtle-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/50 touch:h-11 flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <Icon icon="solar:add-linear" className="size-4" aria-hidden />
              {t("Deal")}
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

/** What is carried, at the pointer, and the two ways it can end. */
function Held({ held }: { held: THeld }) {
  const { deal, width, dx, dy, x, y, over } = held;
  const end = (is: string) =>
    cn(
      "pointer-events-auto flex h-14 w-40 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-[scale,background-color] duration-(--duration-fast)",
      over === is && "scale-105",
    );
  return createPortal(
    <>
      <div className="animate-in fade-in slide-in-from-bottom-4 pointer-events-none fixed inset-x-0 bottom-[calc(var(--tab-bar)+1rem)] z-60 flex justify-center gap-2">
        <span
          data-drop="won"
          className={cn(
            end("won"),
            over === "won"
              ? "bg-success text-success-foreground"
              : "bg-popover text-success shadow-elevated",
          )}
        >
          <Icon icon="solar:cup-star-bold" className="size-5" aria-hidden />
          {t("Won")}
        </span>
        <span
          data-drop="lost"
          className={cn(
            end("lost"),
            over === "lost"
              ? "bg-destructive text-destructive-foreground"
              : "bg-popover text-destructive shadow-elevated",
          )}
        >
          <Icon icon="solar:close-circle-bold" className="size-5" aria-hidden />
          {t("Lost")}
        </span>
      </div>
      <div
        aria-hidden
        style={{ width, translate: `${x - dx}px ${y - dy}px` }}
        className={cn(
          "bg-card shadow-elevated pointer-events-none fixed top-0 left-0 z-50 flex rotate-2 flex-col gap-1.5 rounded-lg px-3 py-2.5 transition-[scale,opacity] duration-(--duration-fast)",
          // Out of the way of what it is about to end as.
          (over === "won" || over === "lost") && "scale-75 opacity-70",
        )}
      >
        <DealCard deal={deal} />
      </div>
    </>,
    document.body,
  );
}
