"use client";

import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { useTeam } from "@/components/inbox/handler";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";
import { useAuth } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { PRESS, VALUE } from "./fact";

/** Someone on the team, by their face. */
export function Person({
  id,
  bare,
  className,
}: {
  id: string | null;
  /** The face alone; the name is on hover. */
  bare?: boolean;
  className?: string;
}) {
  const team = useTeam();
  const { user } = useAuth();
  const name = team.find((one) => one.id === id)?.fullName;
  // On a team of one it is always the same face.
  if (bare && team.length < 2) return null;
  if (!id || !name)
    return bare ? null : (
      <span className={cn("text-subtle-foreground", className)}>
        {t("Nobody")}
      </span>
    );
  return (
    <span
      title={bare ? name : undefined}
      className={cn("flex min-w-0 items-center gap-1.5", className)}
    >
      <ContactAvatar name={name} size={18} className="text-[8px]!" />
      {bare ? (
        <span className="sr-only">{name}</span>
      ) : (
        <span className="truncate">{id === user.id ? t("You") : name}</span>
      )}
    </span>
  );
}

/** Whose it is, to press: it opens the team. */
export function PersonPicker({
  value,
  onChange,
  label,
  disabled,
  compact,
  className,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  label: string;
  disabled?: boolean;
  /** The face alone. */
  compact?: boolean;
  className?: string;
}) {
  const team = useTeam();
  const { user } = useAuth();
  if (compact && team.length < 2) return null;
  if (disabled)
    return <Person id={value} bare={compact} className="px-2 text-sm" />;
  // You first: that is who it mostly is.
  const people = team.toSorted(
    (a, b) => Number(b.id === user.id) - Number(a.id === user.id),
  );
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            VALUE,
            PRESS,
            "flex items-center",
            compact && "touch:w-10 w-7 justify-center px-0",
            className,
          )}
        >
          {value || !compact ? (
            <Person id={value} bare={compact} />
          ) : (
            <Icon
              icon="solar:user-plus-rounded-linear"
              className="text-subtle-foreground size-4"
              aria-hidden
            />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-52">
        {people.map(({ id }) => (
          <DropdownMenuItem
            key={id}
            onSelect={() => id !== value && onChange(id)}
          >
            <Person id={id} className="flex-1" />
            {id === value ? (
              <Icon
                icon="solar:check-linear"
                className="size-3.5"
                aria-label={t("Now")}
              />
            ) : null}
          </DropdownMenuItem>
        ))}
        {value ? (
          <DropdownMenuItem
            onSelect={() => onChange(null)}
            className="text-muted-foreground"
          >
            {t("Nobody")}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
