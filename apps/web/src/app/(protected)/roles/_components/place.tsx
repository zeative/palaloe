"use client";

import type { TCrmChannel } from "@palaloe/contracts";
import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import { Switch } from "@/components/ui/switch";
import { logoOf } from "@/constants/platforms";
import { besideLogo } from "@/utils/account-tags";
import { cn } from "@/utils/classname";

/** What of an account is closed to a role, and what turns it. */
export type TPlaces = {
  closed: ReadonlySet<string>;
  /** Opens it again, or closes it. */
  onTurn: (id: string) => void;
  disabled: boolean;
};

/** One thing that is open to them or not. What is in a closed one is closed as well. */
export function Place({
  id,
  name,
  icon,
  isStrong,
  isWithin,
  closed,
  onTurn,
  disabled,
  children,
}: TPlaces & {
  id: string;
  name: string;
  icon?: React.ReactNode;
  isStrong?: boolean;
  /** Whether something around it is closed already. */
  isWithin?: boolean;
  /** Beside its name. */
  children?: React.ReactNode;
}) {
  const isOpen = !isWithin && !closed.has(id);
  return (
    <div className="flex min-h-9 items-center gap-2.5 max-md:min-h-11">
      {icon}
      <span
        className={cn(
          "min-w-0 truncate text-sm",
          isStrong && "font-medium",
          !isOpen && "text-subtle-foreground line-through decoration-1",
        )}
      >
        {name}
      </span>
      {children}
      <Switch
        className="ml-auto shrink-0"
        checked={isOpen}
        disabled={disabled || isWithin}
        onCheckedChange={() => onTurn(id)}
        aria-label={name}
      />
    </div>
  );
}

/** One account, folded: what is in it can be hundreds of rows. */
export function PlacesOf({
  account,
  note,
  isUnfolded,
  onFold,
  children,
}: {
  account: TCrmChannel;
  /** Beside its name: how much of it is closed, or how much there is. */
  note: string | null;
  isUnfolded: boolean;
  onFold: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border">
      <button
        type="button"
        aria-expanded={isUnfolded}
        onClick={onFold}
        className={cn(
          "hover:bg-accent/35 focus-visible:ring-ring/50 flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm focus-visible:ring-2 focus-visible:outline-none",
          isUnfolded && "rounded-b-none",
        )}
      >
        <Icon
          icon={logoOf(account)}
          className="size-4.5 shrink-0"
          aria-hidden
        />
        <span className="min-w-0 truncate font-medium">
          {besideLogo(account.name)}
        </span>
        <AccountTag accountId={account.id} />
        {note ? (
          <span className="text-subtle-foreground shrink-0 text-xs tabular-nums">
            {note}
          </span>
        ) : null}
        <Chevron isOpen={isUnfolded} className="ml-auto size-4" />
      </button>
      {isUnfolded ? (
        <div className="custom-scrollbar border-t md:max-h-[28rem] md:overflow-y-auto">
          {children}
        </div>
      ) : null}
    </div>
  );
}

const Chevron = ({
  isOpen,
  className,
}: {
  isOpen: boolean;
  className?: string;
}) => (
  <Icon
    icon="solar:alt-arrow-right-linear"
    className={cn(
      "text-subtle-foreground shrink-0 transition-[rotate] duration-(--duration-fast)",
      isOpen && "rotate-90",
      className,
    )}
    aria-hidden
  />
);

/** What a part of it is known by, and what shows the things in it. */
export function Fold({
  label,
  isOpen,
  isShut,
  onFold,
  children,
}: {
  label: string;
  isOpen: boolean;
  /** Closed as a whole: there is nothing in it to choose. */
  isShut: boolean;
  onFold: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={isOpen && !isShut}
      aria-label={label}
      disabled={isShut}
      onClick={onFold}
      className="focus-visible:ring-ring/50 -ml-1 flex items-center gap-1.5 rounded-md p-1 focus-visible:ring-2 focus-visible:outline-none"
    >
      <Chevron
        isOpen={isOpen && !isShut}
        className={cn("size-3.5", isShut && "opacity-0")}
      />
      {children}
    </button>
  );
}
