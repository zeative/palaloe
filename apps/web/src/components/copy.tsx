"use client";

import { Icon } from "@/components/icon";
import { useEffect, useState } from "react";
import { OutLink } from "@/components/out-link";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";

/** Over plain http the clipboard API is missing, so fall back to the old way. */
async function copy(text: string) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const field = document.createElement("textarea");
  field.value = text;
  field.style.position = "fixed";
  field.style.opacity = "0";
  // Inside an open dialog, focus may not leave it.
  const host =
    document.activeElement?.closest("[role=dialog]") ?? document.body;
  host.append(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  if (!copied) throw new Error(t("Copying is blocked"));
}

export function CopyButton({
  value,
  label,
  className,
}: {
  value: string;
  /** What is copied, e.g. "callback URL". */
  label: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 1500);
    return () => clearTimeout(timer);
  }, [state]);

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className={cn("text-muted-foreground shrink-0", className)}
      title={
        state === "failed" ? t("Select it and copy it by hand") : t("Copy")
      }
      aria-label={
        state === "copied"
          ? t("Copied {name}", { name: label })
          : t("Copy {name}", { name: label })
      }
      onClick={() =>
        copy(value).then(
          () => setState("copied"),
          () => setState("failed"),
        )
      }
    >
      <Icon
        icon={
          state === "copied"
            ? "solar:check-linear"
            : state === "failed"
              ? "solar:danger-circle-linear"
              : "solar:copy-linear"
        }
        className={cn("size-3.5", state === "copied" && "text-success")}
        aria-hidden
      />
    </Button>
  );
}

/** One value to paste somewhere else, such as a URL. */
export function CopyValue({
  label,
  value,
  pasteAt,
}: {
  label: string;
  value: string;
  /** Where it has to go, and that page. */
  pasteAt?: { where: string; url: string };
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center justify-between gap-3 pr-9">
        <span className="text-muted-foreground shrink-0 text-xs">{label}</span>
        {pasteAt ? <OutLink href={pasteAt.url}>{pasteAt.where}</OutLink> : null}
      </div>
      <div className="flex min-w-0 items-center gap-1">
        <code
          className="bg-muted min-w-0 flex-1 truncate rounded-md px-2 py-1.5 font-mono text-xs"
          title={value}
        >
          {value}
        </code>
        <CopyButton value={value} label={label.toLowerCase()} />
      </div>
    </div>
  );
}

/** Lines for a file or a terminal, copied as they are. */
export function CopyBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-muted relative min-w-0 rounded-lg">
      <pre className="custom-scrollbar overflow-x-auto py-2.5 pr-11 pl-3 font-mono text-xs leading-5">
        {value.split("\n").map((line, i) => (
          <span
            key={i}
            className={cn(
              "block",
              line.startsWith("#") && "text-muted-foreground",
            )}
          >
            {line || " "}
          </span>
        ))}
      </pre>
      <CopyButton
        value={value}
        label={label}
        className="bg-muted absolute top-1 right-1 size-7"
      />
    </div>
  );
}
