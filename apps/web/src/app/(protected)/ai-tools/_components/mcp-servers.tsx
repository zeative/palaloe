"use client";

import type { TMcpServer } from "@palaloe/contracts";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { Section } from "@/components/page";
import { hostOf } from "@/components/service";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { said, t } from "@/i18n";
import { useMcpServerActions, useMcpServers } from "@/services/mcp-servers";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { McpEditor } from "./mcp-editor";

/** Tools that come from elsewhere, a whole box at a time. */
export function McpServers() {
  const canEdit = useCanEdit();
  const { data, isError, refetch } = useMcpServers();
  const { remove } = useMcpServerActions();
  const [editing, setEditing] = useState<TMcpServer | "new" | null>(null);
  const [removing, setRemoving] = useState<TMcpServer | null>(null);
  // Nothing there, and nothing they could do about it.
  if (data?.length === 0 && !canEdit) return null;
  return (
    <Section id="mcp-servers" title={t("MCP servers")}>
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load them")}
          onRetry={() => void refetch()}
        />
      ) : !data ? (
        <Skeleton className="h-12 w-full" />
      ) : (
        <>
          {data.length > 0 ? (
            <ul className="-my-1.5 flex flex-col">
              {data.map((server) => (
                <Server
                  key={server.id}
                  server={server}
                  onEdit={() => setEditing(server)}
                  onRemove={() => setRemoving(server)}
                />
              ))}
            </ul>
          ) : null}
          {canEdit ? (
            <Button
              variant="outline"
              size="sm"
              className={cn("w-fit", data.length > 0 && "mt-3")}
              onClick={() => setEditing("new")}
            >
              <Icon icon="solar:add-linear" aria-hidden />
              {t("Connect a server")}
            </Button>
          ) : null}
        </>
      )}
      {editing ? (
        <McpEditor
          key={editing === "new" ? "new" : editing.id}
          server={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("Delete {name}?", { name: removing?.name })}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, { onSettled: () => setRemoving(null) });
        }}
      />
    </Section>
  );
}

function Server({
  server: { id, name, url, tools, on, isOn, problem },
  onEdit,
  onRemove,
}: {
  server: TMcpServer;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const canEdit = useCanEdit();
  const { turn } = useMcpServerActions();
  return (
    <li className="group/row flex min-h-14 items-center gap-3 py-1.5">
      <button
        type="button"
        disabled={!canEdit}
        onClick={onEdit}
        className={cn(
          "focus-visible:ring-ring/50 flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:ring-2 focus-visible:outline-none",
          !isOn && "opacity-50",
        )}
      >
        <span className="bg-muted grid size-9 shrink-0 place-items-center rounded-xl">
          <Icon
            icon="solar:server-square-linear"
            className="size-[1.125rem]"
            aria-hidden
          />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{name}</span>
          {problem ? (
            <span
              className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs"
              title={said(problem)}
            >
              <StatusGlyph shape="failed" className="size-3.5" />
              <span className="truncate">{said(problem)}</span>
            </span>
          ) : (
            <span className="text-subtle-foreground truncate text-xs">
              {t("{host}, {on} of {all} tools", {
                host: hostOf(url),
                on: on.length,
                all: tools.length,
              })}
            </span>
          )}
        </span>
      </button>
      {canEdit ? (
        <RowMenu label={t("More for {name}", { name })}>
          <DropdownMenuItem onSelect={onEdit}>
            <Icon icon="solar:pen-linear" className="size-4" aria-hidden />
            {t("Change")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={onRemove}
          >
            <Icon
              icon="solar:trash-bin-minimalistic-linear"
              className="size-4"
              aria-hidden
            />
            {t("Delete")}
          </DropdownMenuItem>
        </RowMenu>
      ) : null}
      <Switch
        aria-label={name}
        checked={isOn}
        disabled={!canEdit}
        onCheckedChange={(next) => turn.mutate({ id, isOn: next })}
      />
    </li>
  );
}
