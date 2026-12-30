"use client";

import type {
  TChangeDealRequest,
  TContactRef,
  TDeal,
  TDealStatus,
} from "@palaloe/contracts";
import { numberIn } from "@palaloe/contracts";
import Link from "next/link";
import { useState } from "react";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { Dot } from "@/components/labels";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { inWords, t } from "@/i18n";
import {
  useCurrency,
  useDealActions,
  useDealStage,
  useDealStages,
  useDeals,
} from "@/services/deals";
import { useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { money, nf, symbolOf } from "@/utils/format";
import { DueText } from "./due";
import { Person } from "./person-picker";
import { ContactPicker } from "./record-picker";

export function Amount({
  value,
  className,
}: {
  value: number | null;
  className?: string;
}) {
  const currency = useCurrency();
  if (value === null) return null;
  return (
    <span className={cn("whitespace-nowrap tabular-nums", className)}>
      {money(value, currency)}
    </span>
  );
}

const OVER = inWords(
  (): Record<Exclude<TDealStatus, "open">, [string, string, string]> => ({
    won: [t("Won"), "solar:cup-star-bold", "text-success"],
    lost: [t("Lost"), "solar:close-circle-bold", "text-destructive"],
  }),
);

/** Where it stands: its stage, or how it ended. */
export function DealState({
  deal: { status, stageId },
  className,
}: {
  deal: Pick<TDeal, "status" | "stageId">;
  className?: string;
}) {
  const stage = useDealStage(stageId);
  if (status !== "open") {
    const [name, icon, tone] = OVER()[status];
    return (
      <span className={cn("flex items-center gap-1.5", className)}>
        <Icon
          icon={icon}
          className={cn("size-3.5 shrink-0", tone)}
          aria-hidden
        />
        {name}
      </span>
    );
  }
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <Dot colour={stage?.colour} />
      <span className="truncate">{stage?.name ?? "—"}</span>
    </span>
  );
}

/** What it is, for how much, and what comes next: a slip on the board. */
export function DealCard({ deal }: { deal: TDeal }) {
  const { contact, company, nextTask } = deal;
  return (
    <>
      <span className="flex min-w-0 items-start gap-1.5">
        <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-5 font-medium break-words">
          {deal.name}
        </span>
        {deal.isAutomatic ? (
          <Icon
            icon="solar:sparkles-linear"
            className="text-brand-text mt-0.75 size-3.5 shrink-0"
            aria-label={t("Nobody on the team made it")}
          />
        ) : null}
      </span>
      {contact || company ? (
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
          {contact ? (
            <ContactAvatar
              name={contact.name}
              src={contact.avatarUrl}
              size={16}
              className="text-[7px]!"
            />
          ) : (
            <Icon
              icon="solar:buildings-2-linear"
              className="size-3.5 shrink-0"
              aria-hidden
            />
          )}
          <span className="truncate">{contact?.name ?? company?.name}</span>
        </span>
      ) : null}
      <span className="flex h-5 min-w-0 items-center gap-2">
        <Amount
          value={deal.amount}
          className="font-display truncate text-sm font-bold tracking-[-0.01em]"
        />
        <span className="ml-auto flex items-center gap-1.5">
          {nextTask?.dueAt ? (
            <span title={nextTask.title} className="flex">
              <DueText due={nextTask} className="text-2xs" />
            </span>
          ) : null}
          <Person id={deal.ownerId} bare />
        </span>
      </span>
    </>
  );
}

/** Moves it along: every stage in a row, the ones it has been through filled. */
export function StagePath({
  deal,
  onChange,
  disabled,
}: {
  deal: TDeal;
  onChange: (stageId: string) => void;
  disabled?: boolean;
}) {
  const stages = useDealStages();
  const isOpen = deal.status === "open";
  const at = isOpen
    ? stages.findIndex(({ id }) => id === deal.stageId)
    : deal.status === "won"
      ? stages.length
      : -1;
  return (
    <ol
      aria-label={t("Stage")}
      className="custom-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 py-1"
    >
      {stages.map(({ id, name }, i) => (
        <li key={id} className="min-w-24 flex-1">
          <button
            type="button"
            disabled={disabled}
            aria-current={i === at && isOpen ? "step" : undefined}
            onClick={() => i !== at && onChange(id)}
            className={cn(
              "group/step focus-visible:ring-ring/50 touch:h-11 flex h-9 w-full flex-col justify-end gap-1.5 rounded-sm text-left text-xs focus-visible:ring-2 focus-visible:outline-none",
              i === at ? "font-semibold" : "text-muted-foreground",
              !disabled && "hover:text-foreground",
            )}
          >
            <span className="w-full truncate">{name}</span>
            <span
              className={cn(
                "h-1 w-full rounded-full transition-colors",
                i <= at
                  ? deal.status === "won"
                    ? "bg-success"
                    : "bg-foreground"
                  : cn(
                      "bg-border",
                      !disabled && "group-hover/step:bg-subtle-foreground/60",
                    ),
              )}
            />
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Asks why, in case it is worth knowing. */
export function LostDialog({
  deal,
  onClose,
  onLost,
}: {
  deal: Pick<TDeal, "id" | "name"> | null;
  onClose: () => void;
  onLost: (changes: { id: string } & TChangeDealRequest) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <Dialog
      open={deal !== null}
      onOpenChange={(isOpen) => {
        if (isOpen) return;
        setReason("");
        onClose();
      }}
    >
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("Why was it lost?")}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!deal) return;
            onLost({
              id: deal.id,
              status: "lost",
              lostReason: reason.trim() || null,
            });
            setReason("");
            onClose();
          }}
        >
          <Input
            autoFocus
            value={reason}
            maxLength={300}
            aria-label={t("Why it was lost")}
            placeholder={t("Too expensive, bought elsewhere…")}
            onChange={(event) => setReason(event.target.value)}
          />
          <DialogFooter>
            <DialogCancel onClick={onClose} />
            <Button type="submit" size="sm">
              {t("Lost")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type TNew = { contact?: TContactRef; companyId?: string; stageId?: string };

/** What is for sale, to whom, for how much. */
export function AddDealDialog({
  initial,
  onClose,
  onAdded,
}: {
  /** Null while it is closed. */
  initial: TNew | null;
  onClose: () => void;
  onAdded?: (deal: TDeal) => void;
}) {
  return (
    <Dialog open={initial !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("New deal")}</DialogTitle>
        </DialogHeader>
        {initial ? (
          <DealForm initial={initial} onClose={onClose} onAdded={onAdded} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function DealForm({
  initial,
  onClose,
  onAdded,
}: {
  initial: TNew;
  onClose: () => void;
  onAdded?: (deal: TDeal) => void;
}) {
  const { add } = useDealActions();
  const currency = useCurrency();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [contact, setContact] = useState(initial.contact ?? null);
  const error = add.error as TApiError | null;
  // Named after whom it is with, until it gets a name of its own.
  const title = name.trim() || contact?.name || "";
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!title) return;
        add.mutate(
          {
            name: title,
            amount: numberIn(amount),
            contactId: contact?.id ?? null,
            ...(initial.stageId ? { stageId: initial.stageId } : {}),
            ...(initial.companyId ? { companyId: initial.companyId } : {}),
          },
          {
            onSuccess: (deal) => {
              onClose();
              onAdded?.(deal);
            },
          },
        );
      }}
    >
      {initial.contact ? null : (
        <Field label={t("Contact")} optional>
          <ContactPicker boxed value={contact} onChange={setContact} />
        </Field>
      )}
      <Field id="deal-name" label={t("Deal")}>
        <Input
          id="deal-name"
          autoFocus
          autoComplete="off"
          value={name}
          maxLength={120}
          placeholder={contact?.name ?? t("20 linen shirts")}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field id="deal-amount" label={t("Amount")} optional>
        <div className="relative">
          <span className="text-subtle-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm">
            {symbolOf(currency)}
          </span>
          <Input
            id="deal-amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            maxLength={24}
            onChange={(event) => setAmount(event.target.value)}
            onBlur={() => {
              const value = numberIn(amount);
              if (value !== null) setAmount(nf.format(value));
            }}
            style={{
              paddingLeft: `${symbolOf(currency).length * 0.55 + 1.25}rem`,
            }}
            className="tabular-nums"
          />
        </div>
      </Field>
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error.message}
        </p>
      ) : null}
      <DialogFooter>
        <DialogCancel onClick={onClose} disabled={add.isPending} />
        <Button
          type="submit"
          size="sm"
          isLoading={add.isPending}
          disabled={!title}
        >
          {t("Add")}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The deals of someone or a company: what is open first, then how the others ended. */
export function DealsOf({
  contactId,
  companyId,
}: {
  contactId?: string;
  companyId?: string;
}) {
  const { data } = useDeals(contactId ? { contactId } : { companyId });
  const deals = data?.pages.flatMap(({ entries }) => entries) ?? [];
  if (deals.length === 0) return null;
  return (
    <ul className="-mx-2 flex flex-col">
      {deals.map((deal) => (
        <li key={deal.id}>
          <Link
            href={`/deals/${deal.id}`}
            prefetch={false}
            className={cn(
              "hover:bg-accent focus-visible:ring-ring/50 touch:min-h-12 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-2 py-1.5 focus-visible:ring-2 focus-visible:outline-none",
              deal.status === "lost" && "opacity-60",
            )}
          >
            <span className="truncate text-sm font-medium">{deal.name}</span>
            <Amount value={deal.amount} className="text-sm" />
            <DealState
              deal={deal}
              className="text-muted-foreground col-start-1 text-xs"
            />
            {deal.nextTask ? (
              <DueText due={deal.nextTask} className="justify-self-end" />
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Another stage, or how it ended, from wherever it is shown. */
export function DealMoves({
  deal,
  onLost,
}: {
  deal: TDeal;
  onLost: () => void;
}) {
  const stages = useDealStages();
  const { change } = useDealActions();
  return (
    <>
      {stages
        .filter(({ id }) => deal.status !== "open" || id !== deal.stageId)
        .map(({ id, name, colour }) => (
          <DropdownMenuItem
            key={id}
            onSelect={() => change.mutate({ id: deal.id, stageId: id })}
          >
            <span className="grid size-4 place-items-center">
              <Dot colour={colour} />
            </span>
            {name}
          </DropdownMenuItem>
        ))}
      {deal.status === "won" ? null : (
        <DropdownMenuItem
          onSelect={() => change.mutate({ id: deal.id, status: "won" })}
        >
          <Icon
            icon="solar:cup-star-bold"
            className="text-success size-4"
            aria-hidden
          />
          {t("Won")}
        </DropdownMenuItem>
      )}
      {deal.status === "lost" ? null : (
        <DropdownMenuItem onSelect={onLost}>
          <Icon
            icon="solar:close-circle-bold"
            className="text-destructive size-4"
            aria-hidden
          />
          {t("Lost")}
        </DropdownMenuItem>
      )}
    </>
  );
}

/** A plus at the head of a list. */
export function PlusButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="text-subtle-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/50 touch:size-10 touch:-my-2 -mr-1.5 grid size-6 place-items-center rounded-md focus-visible:ring-2 focus-visible:outline-none"
    >
      <Icon icon="solar:add-linear" className="size-4" aria-hidden />
    </button>
  );
}

/** Open deals of a contact with a way to add one, wherever they are shown. */
export function useAddDeal(initial: TNew) {
  const [isOpen, setIsOpen] = useState(false);
  const canEdit = useMay()("deals", "edit");
  return {
    button: canEdit ? (
      <PlusButton label={t("New deal")} onClick={() => setIsOpen(true)} />
    ) : null,
    dialog: (
      <AddDealDialog
        initial={isOpen ? initial : null}
        onClose={() => setIsOpen(false)}
      />
    ),
  };
}
