"use client";

import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import { logoOf } from "@/constants/platforms";
import { t } from "@/i18n";
import { useChannels } from "@/services/channels";
import { besideLogo } from "@/utils/account-tags";
import { cn } from "@/utils/classname";

const CHIP =
  "focus-visible:ring-ring/50 touch:h-11 flex h-9 max-w-full items-center gap-2 rounded-lg border px-2.5 text-sm transition-[background-color,border-color] focus-visible:ring-2 focus-visible:outline-none";
const look = (isOn: boolean) =>
  cn(
    CHIP,
    isOn
      ? "border-foreground bg-accent/60 font-medium"
      : "border-input text-muted-foreground hover:bg-accent/60",
  );

/** The accounts someone works in: some of them, or `null` for every one there is. */
export function ChannelPicker({
  id,
  value,
  onChange,
  mayHaveAll,
  only = null,
  disabled,
  labelledBy,
}: {
  id?: string;
  value: string[] | null;
  onChange: (value: string[] | null) => void;
  /** Nobody gives away more than they have. */
  mayHaveAll: boolean;
  /** Those of their role: with no others is there a choice. */
  only?: string[] | null;
  disabled?: boolean;
  labelledBy?: string;
}) {
  const { data = [] } = useChannels();
  const accounts = data.filter(
    (one) =>
      (!one.sample || !!value?.includes(one.id)) &&
      (only?.includes(one.id) ?? true),
  );
  const toggle = (account: string) => {
    const now = value ?? [];
    onChange(
      now.includes(account)
        ? now.filter((one) => one !== account)
        : [...now, account],
    );
  };
  return (
    <div
      id={id}
      role="group"
      aria-labelledby={labelledBy}
      className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto"
    >
      {mayHaveAll ? (
        <button
          type="button"
          aria-pressed={value === null}
          disabled={disabled}
          onClick={() => onChange(value === null ? [] : null)}
          className={look(value === null)}
        >
          {t("All|channels someone works in")}
        </button>
      ) : null}
      {accounts.map((account) => {
        const isOn = !!value?.includes(account.id);
        return (
          <button
            key={account.id}
            type="button"
            aria-pressed={isOn}
            disabled={disabled}
            onClick={() => toggle(account.id)}
            className={look(isOn)}
          >
            <Icon
              icon={logoOf(account)}
              className="size-4 shrink-0"
              aria-hidden
            />
            <span className="truncate">{besideLogo(account.name)}</span>
            <AccountTag accountId={account.id} />
          </button>
        );
      })}
    </div>
  );
}

const SHOWN = 4;

/** The same, to read: the logos of the accounts someone is kept to. */
export function ChannelMarks({
  channels,
  className,
}: {
  channels: string[];
  className?: string;
}) {
  const { data = [] } = useChannels();
  const accounts = data.filter(({ id }) => channels.includes(id));
  const more = accounts.length - SHOWN;
  const names = accounts.map(({ name }) => besideLogo(name)).join(", ");
  return (
    <span
      className={cn("flex items-center gap-1", className)}
      title={names || undefined}
    >
      <span className="sr-only">{names || t("No channel")}</span>
      {accounts.slice(0, SHOWN).map((account) => (
        <Icon
          key={account.id}
          icon={logoOf(account)}
          className="size-3.5"
          aria-hidden
        />
      ))}
      {more > 0 ? (
        <span aria-hidden className="text-subtle-foreground text-xs">
          +{more}
        </span>
      ) : null}
    </span>
  );
}
