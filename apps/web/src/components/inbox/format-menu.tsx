"use client";

import type { RefObject } from "react";
import type { TMarkup } from "./message";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { inWords, t } from "@/i18n";

// WhatsApp's own markup; the customer's app renders it.
const FORMATS = inWords(
  () =>
    [
      {
        marker: "*",
        label: t("Bold"),
        icon: "solar:text-bold-linear",
        sample: "*text*",
      },
      {
        marker: "_",
        label: t("Italic"),
        icon: "solar:text-italic-linear",
        sample: "_text_",
      },
      {
        marker: "~",
        label: t("Strikethrough"),
        icon: "solar:text-cross-linear",
        sample: "~text~",
      },
      {
        marker: "```",
        label: t("Monospace"),
        icon: "solar:code-linear",
        sample: "```text```",
      },
    ] as const,
);

/** Discord's Markdown, where one star is not yet bold. */
const ON_DISCORD: Record<string, string> = { "*": "**", "~": "~~", "```": "`" };
const formatsOf = (markup: TMarkup) =>
  markup === "discord"
    ? FORMATS().map((one) => {
        const marker = ON_DISCORD[one.marker] ?? one.marker;
        return { ...one, marker, sample: `${marker}text${marker}` };
      })
    : FORMATS();

type FormatMenuProps = {
  markup: TMarkup;
  onFormat: (marker: string) => void;
  disabled?: boolean;
  returnFocusRef?: RefObject<HTMLTextAreaElement | null>;
  className?: string;
};

export function FormatMenu({
  markup,
  onFormat,
  disabled,
  returnFocusRef,
  className,
}: FormatMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={className}
          title={t("Format")}
          aria-label={t("Format text")}
          disabled={disabled}
        >
          <Icon icon="solar:text-format-linear" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        className="w-52"
        onCloseAutoFocus={(e) => {
          if (!returnFocusRef?.current) return;
          e.preventDefault();
          returnFocusRef.current.focus();
        }}
      >
        <DropdownMenuLabel className="text-muted-foreground text-xs font-medium">
          {t("Wrap selection")}
        </DropdownMenuLabel>
        {formatsOf(markup).map((f) => (
          <DropdownMenuItem
            key={f.label}
            onSelect={() => onFormat(f.marker)}
            className="cursor-pointer"
          >
            <Icon
              icon={f.icon}
              className="text-muted-foreground h-4 w-4"
              aria-hidden
            />
            {f.label}
            <span className="text-2xs text-subtle-foreground ml-auto font-mono">
              {f.sample}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
