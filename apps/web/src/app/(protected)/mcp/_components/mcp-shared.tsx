"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils/classname";
import { formatDate } from "@/utils/format";
import type { McpKey } from "../_api";

export const MCP_SERVER_NAME = "palaloe";
export const KEY_PLACEHOLDER = "YOUR_API_KEY";

export const mcpEndpoint = () =>
  `${(process.env.NEXT_PUBLIC_BE_URL ?? "").replace(/\/+$/, "")}/mcp`;

export type ClientId = "claude-code" | "claude-desktop" | "cursor";

export const CLIENTS: { id: ClientId; label: string; hint: string }[] = [
  { id: "claude-code", label: "Claude Code", hint: "Run this in a terminal." },
  {
    id: "claude-desktop",
    label: "Claude Desktop",
    hint: "Add to claude_desktop_config.json (Settings → Developer → Edit Config), then restart Claude. Needs Node.js.",
  },
  {
    id: "cursor",
    label: "Cursor & others",
    hint: "Add to .cursor/mcp.json, or any client that accepts a URL with headers.",
  },
];

export function clientConfig(
  client: ClientId,
  key: string,
  endpoint = mcpEndpoint(),
) {
  switch (client) {
    case "claude-code":
      return `claude mcp add --transport http ${MCP_SERVER_NAME} ${endpoint} \\\n  --header "Authorization: Bearer ${key}"`;
    case "claude-desktop":
      return JSON.stringify(
        {
          mcpServers: {
            [MCP_SERVER_NAME]: {
              command: "npx",
              args: [
                "-y",
                "mcp-remote",
                endpoint,
                "--header",
                `Authorization:Bearer ${key}`,
              ],
            },
          },
        },
        null,
        2,
      );
    case "cursor":
      return JSON.stringify(
        {
          mcpServers: {
            [MCP_SERVER_NAME]: {
              url: endpoint,
              headers: { Authorization: `Bearer ${key}` },
            },
          },
        },
        null,
        2,
      );
  }
}

export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  className,
  variant = "outline",
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  variant?: "outline" | "ghost" | "default";
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => void (timer.current && clearTimeout(timer.current)),
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  };

  return (
    <Button
      type="button"
      variant={variant}
      size="sm"
      onClick={copy}
      className={className}
    >
      <Icon
        icon={
          state === "copied"
            ? "solar:check-linear"
            : state === "failed"
              ? "solar:close-linear"
              : "solar:copy-linear"
        }
        className="size-4"
        aria-hidden
      />
      <span aria-live="polite">
        {state === "copied"
          ? copiedLabel
          : state === "failed"
            ? "Copy failed"
            : label}
      </span>
    </Button>
  );
}

export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="bg-muted/40 min-w-0 overflow-hidden rounded-lg border">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-1.5">
        <span className="text-muted-foreground text-xs">{label}</span>
        <CopyButton value={code} variant="ghost" className="h-7" />
      </div>
      <pre
        className="overflow-x-auto p-3 font-mono text-xs leading-relaxed"
        aria-label={label}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

const STATUS_TONE = {
  ok: "bg-success/10 text-success",
  attention: "bg-warning/10 text-warning",
  failed: "bg-destructive/10 text-destructive",
  neutral: "bg-muted text-muted-foreground",
} as const;

const DAY = 24 * 60 * 60 * 1000;

export function statusOf(
  key: McpKey,
  now: number,
): { tone: keyof typeof STATUS_TONE; label: string; icon: string } {
  if (key.status === "REVOKED")
    return {
      tone: "neutral",
      label: "Revoked",
      icon: "solar:forbidden-circle-linear",
    };
  if (
    key.status === "EXPIRED" ||
    (key.expiresAt && new Date(key.expiresAt).getTime() <= now)
  ) {
    return {
      tone: "failed",
      label: "Expired",
      icon: "solar:danger-circle-linear",
    };
  }
  if (key.expiresAt) {
    const days = Math.ceil((new Date(key.expiresAt).getTime() - now) / DAY);
    if (days <= 14)
      return {
        tone: "attention",
        label: `Expires in ${days} ${days === 1 ? "day" : "days"}`,
        icon: "solar:clock-circle-linear",
      };
    return {
      tone: "ok",
      label: `Active until ${formatDate(key.expiresAt)}`,
      icon: "solar:check-circle-linear",
    };
  }
  return { tone: "ok", label: "Active", icon: "solar:check-circle-linear" };
}

export function StatusPill({
  status,
  className,
}: {
  status: ReturnType<typeof statusOf>;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        STATUS_TONE[status.tone],
        className,
      )}
    >
      <Icon icon={status.icon} className="size-3" aria-hidden />
      {status.label}
    </span>
  );
}

export function InlineError({ message }: { message: string }) {
  return (
    <div
      className="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
      role="alert"
    >
      <Icon
        icon="solar:danger-circle-linear"
        className="text-destructive mt-0.5 size-4 shrink-0"
        aria-hidden
      />
      <span className="min-w-0 wrap-break-word">{message}</span>
    </div>
  );
}
