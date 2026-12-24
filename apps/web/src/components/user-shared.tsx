"use client";

import { Input } from "@/components/ui/input";
import { cn } from "@/utils/classname";
import { Icon } from "@iconify/react";
import type { TRole } from "@palaloe/contracts";
import { ROLE_META } from "@/constants/roles";
import { useState } from "react";

export function RoleBadge({
  role,
  className,
}: {
  role: TRole;
  className?: string;
}) {
  const { label, icon } = ROLE_META[role];
  return (
    <span
      className={cn(
        "bg-muted inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium",
        className,
      )}
    >
      <Icon icon={icon} className="size-3" aria-hidden />
      {label}
    </span>
  );
}

export function initialOf(name: string, email?: string) {
  const source = name.trim() || email?.trim() || "?";
  return source.charAt(0).toUpperCase();
}

export function Initial({
  name,
  email,
  className,
}: {
  name: string;
  email?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        className,
      )}
      aria-hidden
    >
      {initialOf(name, email)}
    </span>
  );
}

export function formatWib(iso: string | null | undefined) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export const errorMessage = (err: unknown, fallback = "Something went wrong") =>
  (err as { message?: string } | null)?.message || fallback;

export function PasswordInput({
  id,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type"> & { id?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? "text" : "password"}
        className={cn("pr-10", className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute top-1/2 right-1 flex size-8 -translate-y-1/2 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
      >
        <Icon
          icon={visible ? "lucide:eye-off" : "lucide:eye"}
          className="size-4"
          aria-hidden
        />
      </button>
    </div>
  );
}
