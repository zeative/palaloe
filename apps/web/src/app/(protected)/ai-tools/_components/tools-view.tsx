"use client";

import type { TOwnTool, TOwnToolRequest } from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AddButton } from "@/components/add-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { Page, Section, SettingRow } from "@/components/page";
import { hostOf } from "@/components/service";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { inWords, said, t, tn } from "@/i18n";
import {
  getAiGlobalConfig,
  updateAiGlobalConfig,
} from "@/services/ai-global-config";
import type {
  TAiGlobalConfigResponse,
  ToolConfigItem,
} from "@/services/ai-global-config/types";
import { useOwnToolActions, useOwnTools } from "@/services/own-tools";
import { CanEditProvider, useCanEdit, useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { McpServers } from "./mcp-servers";
import { ToolEditor } from "./tool-editor";

/** To start from: the hard part of the first one is to think of it. */
const STARTERS = inWords(
  (): Pick<TOwnToolRequest, "name" | "when" | "inputs" | "isAction">[] => [
    {
      name: t("Check membership"),
      when: t(
        "The customer asks whether they are a member, until when, or what they get as one",
      ),
    },
    {
      name: t("Look up a payment"),
      when: t("The customer asks whether their payment came in"),
      inputs: [{ name: t("Invoice"), kind: "text", about: t("Like INV-2041") }],
    },
    {
      name: t("Book a meeting"),
      when: t("The customer wants to meet and has said when"),
      inputs: [
        { name: t("Day"), kind: "date" },
        { name: t("Time"), kind: "text", about: t("24 hours, like 14:00") },
        {
          name: t("About|what a meeting is about"),
          kind: "text",
          isRequired: false,
        },
      ],
      isAction: true,
    },
  ],
);

type TEditing = {
  tool?: TOwnTool;
  draft?: ReturnType<typeof STARTERS>[number];
};

/** Everything the AI can do while it talks to a customer. */
export function ToolsView() {
  // Its own tools send customers' details to an address: whoever connects things.
  const mayConnect = useMay()("connections", "edit");
  const { data, isError, refetch } = useOwnTools();
  const [editing, setEditing] = useState<TEditing | null>(null);
  const [removing, setRemoving] = useState<TOwnTool | null>(null);
  const { remove } = useOwnToolActions();
  return (
    <Page
      narrow
      actions={
        mayConnect ? (
          <AddButton onClick={() => setEditing({})}>{t("New tool")}</AddButton>
        ) : null
      }
    >
      <CanEditProvider value={mayConnect}>
        <Section id="own-tools" title={t("Yours")}>
          {isError && !data ? (
            <ErrorState
              title={t("Couldn't load them")}
              onRetry={() => void refetch()}
            />
          ) : !data ? (
            <Skeleton className="h-12 w-full" />
          ) : data.length > 0 ? (
            <ul className="-my-1.5 flex flex-col">
              {data.map((tool) => (
                <OwnTool
                  key={tool.id}
                  tool={tool}
                  onEdit={() => setEditing({ tool })}
                  onRemove={() => setRemoving(tool)}
                />
              ))}
            </ul>
          ) : mayConnect ? (
            <ul className="flex flex-wrap gap-1.5">
              {STARTERS().map((draft) => (
                <li key={draft.name}>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-auto min-h-7 rounded-full px-3 py-1 text-xs"
                    onClick={() => setEditing({ draft })}
                  >
                    {draft.name}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-subtle-foreground text-sm">{t("None")}</span>
          )}
        </Section>
        <McpServers />
      </CanEditProvider>
      <BuiltIn />
      {editing ? (
        <ToolEditor
          key={editing.tool?.id ?? editing.draft?.name ?? "new"}
          tool={editing.tool}
          draft={editing.draft}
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
    </Page>
  );
}

function OwnTool({
  tool,
  onEdit,
  onRemove,
}: {
  tool: TOwnTool;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const canEdit = useCanEdit();
  const { turn } = useOwnToolActions();
  const { id, name, url, isOn, runs, problem } = tool;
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
            icon="solar:plug-circle-linear"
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
              {hostOf(url)}
              {runs > 0
                ? `, ${tn(runs, "used {n} time", "used {n} times")}`
                : null}
            </span>
          )}
        </span>
      </button>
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
      <Switch
        aria-label={name}
        checked={isOn}
        disabled={!canEdit}
        onCheckedChange={(next) => turn.mutate({ id, isOn: next })}
      />
    </li>
  );
}

// --- What comes with it -------------------------------------------------------------

/** What each does, for a person: its own description is written for the model. */
const BUILT_IN = inWords((): Record<string, string> => ({
  search_products: t("Find products and prices"),
  check_order: t("Look up the customer's orders"),
  save_deal: t("Write down a deal"),
  remind_team: t("Remind the team"),
  escalate_to_human: t("Hand over to a person"),
}));
const CONFIG = ["ai-global-config"] as const;

function BuiltIn() {
  const client = useQueryClient();
  const canEdit = useCanEdit();
  const mayConnect = useMay()("connections", "edit");
  const { data } = useQuery({
    queryKey: CONFIG,
    queryFn: async () => (await getAiGlobalConfig()).content,
  });
  const change = useMutation<unknown, TApiError, ToolConfigItem>({
    mutationFn: (tool) => updateAiGlobalConfig({ toolConfigs: [tool] }),
    onMutate: (tool) =>
      client.setQueryData<TAiGlobalConfigResponse | null>(CONFIG, (now) =>
        now
          ? {
              ...now,
              toolConfigs: now.toolConfigs.map((one) =>
                one.name === tool.name ? { ...one, ...tool } : one,
              ),
            }
          : now,
      ),
    onError: ({ message }) => toast.error(message),
    onSettled: () => void client.invalidateQueries({ queryKey: CONFIG }),
  });
  return (
    <Section id="tools" title={t("Built in")}>
      {!data ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        data.toolConfigs.map((tool) => {
          const label = BUILT_IN()[tool.name] ?? tool.name.replaceAll("_", " ");
          const isMissing = tool.available === false;
          return (
            <SettingRow key={tool.name} label={label}>
              <span className="flex items-center gap-3">
                {isMissing ? (
                  mayConnect ? (
                    <Link
                      href="/accounts"
                      className="tap text-muted-foreground hover:text-foreground shrink-0 text-xs whitespace-nowrap"
                    >
                      {t("Connect your store")}
                    </Link>
                  ) : (
                    <span className="text-subtle-foreground text-xs">
                      {t("No store connected")}
                    </span>
                  )
                ) : null}
                <Switch
                  aria-label={label}
                  disabled={!canEdit || isMissing}
                  checked={
                    !isMissing &&
                    tool.enabled &&
                    tool.accessLevel === "EXTERNAL"
                  }
                  onCheckedChange={(enabled) =>
                    change.mutate({
                      name: tool.name,
                      enabled,
                      accessLevel: "EXTERNAL",
                    })
                  }
                />
              </span>
            </SettingRow>
          );
        })
      )}
    </Section>
  );
}
