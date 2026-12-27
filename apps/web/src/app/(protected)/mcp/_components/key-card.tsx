"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { SectionCard } from "@/components/analytics/section-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import type { TResponse } from "@palaloe/contracts";
import { formatAgo, formatDate } from "@/utils/format";
import { SettingList, SettingRow } from "./setting-row";
import {
  MCP_KEYS_KEY,
  useUpdateMcpKey,
  type McpDomain,
  type McpKey,
} from "../_api";
import { StatusPill, statusOf } from "./mcp-shared";

type KeysResponse = TResponse<McpKey[]>;
type KeyField = "domains" | "allowPii";

function patchKey(
  old: KeysResponse | undefined,
  id: string,
  patch: Partial<McpKey>,
) {
  if (!old?.content) return old;
  return {
    ...old,
    content: old.content.map((k) => (k.id === id ? { ...k, ...patch } : k)),
  };
}

// The one write path for access switches: flip in the cache, send, roll back the field on failure.
export function useKeySettingMutation() {
  const queryClient = useQueryClient();
  const { mutateAsync } = useUpdateMcpKey();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const save = async <F extends KeyField>(
    key: McpKey,
    field: F,
    value: McpKey[F],
    copy: { success: string; reverted: string },
  ) => {
    const pendingKey = `${key.id}:${field}`;
    const previous = key[field];
    setPending((s) => new Set(s).add(pendingKey));
    queryClient.setQueryData<KeysResponse>(MCP_KEYS_KEY, (old) =>
      patchKey(old, key.id, { [field]: value }),
    );
    await queryClient.cancelQueries({ queryKey: MCP_KEYS_KEY });
    // Cancelling reverts an in-flight read to its pre-fetch data, so re-apply the flip.
    queryClient.setQueryData<KeysResponse>(MCP_KEYS_KEY, (old) =>
      patchKey(old, key.id, { [field]: value }),
    );

    try {
      await mutateAsync({ id: key.id, [field]: value });
      toast.success(copy.success);
    } catch (err) {
      queryClient.setQueryData<KeysResponse>(MCP_KEYS_KEY, (old) =>
        patchKey(old, key.id, { [field]: previous }),
      );
      toast.error(copy.reverted, { description: getError(err).message });
    } finally {
      setPending((s) => {
        const next = new Set(s);
        next.delete(pendingKey);
        return next;
      });
      queryClient.invalidateQueries({ queryKey: MCP_KEYS_KEY });
    }
  };

  return {
    save,
    isPending: (id: string, field: KeyField) => pending.has(`${id}:${field}`),
  };
}

function PendingIcon({ show }: { show: boolean }) {
  return (
    <Icon
      icon="solar:loader-linear"
      className={cn(
        "text-muted-foreground size-3.5 animate-spin",
        !show && "invisible",
      )}
      aria-hidden
    />
  );
}

function OnOff({ on }: { on: boolean }) {
  return (
    <span className="text-muted-foreground w-12 text-xs">
      {on ? "On" : "Off"}
    </span>
  );
}

export type KeyAction = "rename" | "regenerate" | "revoke" | "logs";

type KeyCardProps = {
  apiKey: McpKey;
  domains: McpDomain[];
  now: number;
  mutation: ReturnType<typeof useKeySettingMutation>;
  onRequestPii: (key: McpKey) => void;
  onAction: (
    action: KeyAction,
    key: McpKey,
    returnFocus: HTMLElement | null,
  ) => void;
};

function UsageLine({ apiKey, now }: { apiKey: McpKey; now: number }) {
  const { calls7d, errors7d } = apiKey.usage;
  return (
    <p className="text-muted-foreground text-xs tabular-nums">
      {apiKey.lastUsedAt ? (
        <>
          Last used{" "}
          <time dateTime={apiKey.lastUsedAt} title={apiKey.lastUsedAt}>
            {formatAgo(apiKey.lastUsedAt, now)}
          </time>
        </>
      ) : (
        "Never used"
      )}
      {" · "}
      {calls7d} {calls7d === 1 ? "call" : "calls"} in 7 days
      {errors7d > 0 ? (
        <span className="text-warning"> ({errors7d} failed)</span>
      ) : null}
    </p>
  );
}

export function KeyCard({
  apiKey,
  domains,
  now,
  mutation,
  onRequestPii,
  onAction,
}: KeyCardProps) {
  const menuRef = useRef<HTMLButtonElement>(null);
  const { save, isPending } = mutation;
  const status = statusOf(apiKey, now);
  const editable = apiKey.status === "ACTIVE" && status.tone !== "failed";
  const domainsBusy = isPending(apiKey.id, "domains");
  const piiBusy = isPending(apiKey.id, "allowPii");
  const label = (id: string) => domains.find((d) => d.id === id)?.label ?? id;

  const toggleDomain = (id: string, on: boolean) => {
    const next = on
      ? [...apiKey.domains, id]
      : apiKey.domains.filter((d) => d !== id);
    save(
      apiKey,
      "domains",
      domains.map((d) => d.id).filter((d) => next.includes(d)),
      {
        success: `${label(id)} turned ${on ? "on" : "off"} for ${apiKey.name}`,
        reverted: `Couldn't turn ${on ? "on" : "off"} ${label(id)} for ${apiKey.name}. It's back ${on ? "off" : "on"}.`,
      },
    );
  };

  const created = `Created ${formatDate(apiKey.createdAt)}${apiKey.createdBy ? ` by ${apiKey.createdBy.fullName}` : ""}`;

  return (
    <SectionCard
      title={apiKey.name}
      description={`${apiKey.keyPrefix}… · ${created}`}
      action={<StatusPill status={status} />}
      className={cn(!editable && "bg-muted/20")}
    >
      <SettingList>
        {domains.map((domain) => {
          const on = apiKey.domains.includes(domain.id);
          // A key always keeps one area; the backend rejects an empty list.
          const lastOne = on && apiKey.domains.length === 1;
          const id = `domain-${apiKey.id}-${domain.id}`;
          return (
            <SettingRow
              key={domain.id}
              label={domain.label}
              description={
                lastOne && editable
                  ? `${domain.description} A key needs at least one area.`
                  : domain.description
              }
              htmlFor={id}
            >
              <PendingIcon show={domainsBusy} />
              <Switch
                id={id}
                checked={on}
                disabled={!editable || domainsBusy || lastOne}
                onCheckedChange={(next) => toggleDomain(domain.id, next)}
              />
              <OnOff on={on} />
            </SettingRow>
          );
        })}

        <SettingRow
          label="Personal data"
          description={
            apiKey.allowPii
              ? "Names, phone numbers, emails and handles are sent as they are."
              : "Names, phone numbers, emails and handles are masked, e.g. B*** S*** and 0812****890."
          }
          htmlFor={`pii-${apiKey.id}`}
        >
          <PendingIcon show={piiBusy} />
          <Switch
            id={`pii-${apiKey.id}`}
            checked={apiKey.allowPii}
            disabled={!editable || piiBusy}
            onCheckedChange={(on) => {
              if (on) return onRequestPii(apiKey);
              save(apiKey, "allowPii", false, {
                success: `Personal data is masked again for ${apiKey.name}`,
                reverted: `Couldn't mask personal data for ${apiKey.name}. It's still visible.`,
              });
            }}
          />
          <OnOff on={apiKey.allowPii} />
        </SettingRow>
      </SettingList>

      <footer className="-mx-5 mt-5 -mb-5 flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3">
        <UsageLine apiKey={apiKey} now={now} />
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onAction("logs", apiKey, null)}
          >
            <Icon icon="solar:list-linear" className="size-4" aria-hidden />
            Usage log
          </Button>
          {apiKey.status !== "REVOKED" ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={menuRef}
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`More actions for ${apiKey.name}`}
                >
                  <Icon
                    icon="solar:menu-dots-bold"
                    className="size-4"
                    aria-hidden
                  />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onSelect={() => onAction("rename", apiKey, menuRef.current)}
                >
                  <Icon
                    icon="solar:pen-linear"
                    className="size-4"
                    aria-hidden
                  />
                  Rename
                </DropdownMenuItem>
                {editable ? (
                  <DropdownMenuItem
                    onSelect={() =>
                      onAction("regenerate", apiKey, menuRef.current)
                    }
                  >
                    <Icon
                      icon="solar:refresh-linear"
                      className="size-4"
                      aria-hidden
                    />
                    Regenerate key
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => onAction("revoke", apiKey, menuRef.current)}
                  className="text-destructive focus:text-destructive"
                >
                  <Icon
                    icon="solar:forbidden-circle-linear"
                    className="size-4"
                    aria-hidden
                  />
                  Revoke key
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </footer>
    </SectionCard>
  );
}

export function KeysSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2" aria-busy="true">
      {[0, 1].map((card) => (
        <div key={card} className="bg-card rounded-xl border shadow-sm">
          <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-64" />
            </div>
            <Skeleton className="h-5 w-16" />
          </div>
          <div className="flex flex-col divide-y p-5">
            {Array.from({ length: 10 }, (_, row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-6 py-4 first:pt-0 last:pb-0"
              >
                <div className="flex flex-col gap-1.5">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-60" />
                </div>
                <Skeleton className="h-5 w-20" />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between border-t px-5 py-3">
            <Skeleton className="h-3 w-48" />
            <Skeleton className="h-8 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}
