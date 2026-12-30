"use client";

import { Input } from "@/components/ui/input";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import { Icon } from "@/components/icon";
import { useState } from "react";

export const errorMessage = (
  err: unknown,
  fallback = t("Something went wrong"),
) => (err as { message?: string } | null)?.message || fallback;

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
        aria-label={visible ? t("Hide password") : t("Show password")}
        aria-pressed={visible}
      >
        <Icon
          icon={visible ? "solar:eye-closed-linear" : "solar:eye-linear"}
          className="size-4"
          aria-hidden
        />
      </button>
    </div>
  );
}
