"use client";

import { useRef, useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/analytics/section-card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { getError } from "@/utils/api";
import { useNow } from "../../accounts/_components/account-shared";
import {
  SettingsGroupHeading,
  UpdatingMarker,
} from "../../ai-configuration/_components/setting-row";
import {
  MCP_KEYS_KEY,
  useGetMcpCatalog,
  useGetMcpKeys,
  useRegenerateMcpKey,
  useRevokeMcpKey,
  type McpKey,
} from "../_api";
import { ConnectGuide } from "./connect-guide";
import {
  KeyCard,
  KeysSkeleton,
  useKeySettingMutation,
  type KeyAction,
} from "./key-card";
import {
  CreateKeyDialog,
  RenameDialog,
  RevealDialog,
  restoreFocus,
  type DialogTarget,
  type Revealed,
} from "./key-dialogs";
import { UsageLogDialog } from "./usage-log-dialog";

export default function McpView() {
  const queryClient = useQueryClient();
  const now = useNow();
  const keysQuery = useGetMcpKeys();
  const catalogQuery = useGetMcpCatalog();
  const mutation = useKeySettingMutation();
  const regenerate = useRegenerateMcpKey();
  const revoke = useRevokeMcpKey();

  const [createOpen, setCreateOpen] = useState(false);
  const [revealed, setRevealed] = useState<Revealed | null>(null);
  const [renameTarget, setRenameTarget] = useState<DialogTarget | null>(null);
  const [regenerateTarget, setRegenerateTarget] = useState<DialogTarget | null>(
    null,
  );
  const [revokeTarget, setRevokeTarget] = useState<DialogTarget | null>(null);
  const [piiTarget, setPiiTarget] = useState<McpKey | null>(null);
  const [logKey, setLogKey] = useState<McpKey | null>(null);
  const createRef = useRef<HTMLButtonElement>(null);

  const keys = keysQuery.data?.content ?? [];
  const domains = catalogQuery.data?.content?.domains ?? [];
  const live = keys.filter((k) => k.status !== "REVOKED");
  const revoked = keys.filter((k) => k.status === "REVOKED");

  const isLoading = keysQuery.isLoading || catalogQuery.isLoading;
  const hasData = !!keysQuery.data && !!catalogQuery.data;
  const failed = (keysQuery.isError || catalogQuery.isError) && !hasData;
  const staleError = keysQuery.isError && !!keysQuery.data;
  const retry = () => {
    keysQuery.refetch();
    catalogQuery.refetch();
  };

  const onAction = (
    action: KeyAction,
    key: McpKey,
    returnFocus: HTMLElement | null,
  ) => {
    if (action === "logs") return setLogKey(key);
    const target = { key, returnFocus };
    if (action === "rename") setRenameTarget(target);
    if (action === "regenerate") setRegenerateTarget(target);
    if (action === "revoke") setRevokeTarget(target);
  };

  const confirmRegenerate = async () => {
    if (!regenerateTarget) return;
    const { key } = regenerateTarget;
    try {
      const res = await regenerate.mutateAsync(key.id);
      await queryClient.invalidateQueries({ queryKey: MCP_KEYS_KEY });
      setRegenerateTarget(null);
      if (res.content)
        setRevealed({
          name: key.name,
          secret: res.content.secret,
          regenerated: true,
        });
    } catch (err) {
      toast.error(
        `Couldn't regenerate ${key.name}. The current key still works.`,
        { description: getError(err).message },
      );
      throw err;
    }
  };

  const confirmRevoke = async () => {
    if (!revokeTarget) return;
    const { key } = revokeTarget;
    try {
      await revoke.mutateAsync(key.id);
      await queryClient.invalidateQueries({ queryKey: MCP_KEYS_KEY });
      setRevokeTarget(null);
      toast.success(
        `${key.name} is revoked. Clients using it no longer have access.`,
      );
    } catch (err) {
      toast.error(`Couldn't revoke ${key.name}. It still works.`, {
        description: getError(err).message,
      });
      throw err;
    }
  };

  const confirmPii = () => {
    if (!piiTarget) return;
    const key = piiTarget;
    setPiiTarget(null);
    mutation.save(key, "allowPii", true, {
      success: `${key.name} can now see personal data`,
      reverted: `Couldn't show personal data to ${key.name}. It's still masked.`,
    });
  };

  const renderCards = (list: McpKey[]) => (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
      {list.map((key) => (
        <KeyCard
          key={key.id}
          apiKey={key}
          domains={domains}
          now={now}
          mutation={mutation}
          onRequestPii={setPiiTarget}
          onAction={onAction}
        />
      ))}
    </div>
  );

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="MCP"
        description="API keys that let AI tools like Claude read your CRM data for analysis. Every key is read-only, and you choose what each one can see."
        actions={
          <Button
            ref={createRef}
            onClick={() => setCreateOpen(true)}
            disabled={!catalogQuery.data}
          >
            <Icon icon="lucide:plus" className="size-4" aria-hidden />
            Create API key
          </Button>
        }
        className="pb-0"
      />

      <div className="flex flex-col gap-4">
        <SettingsGroupHeading
          title="API keys"
          description="Access changes save as you make them and apply to the key's next request."
          aside={
            keysQuery.isFetching && !keysQuery.isLoading ? (
              <UpdatingMarker />
            ) : null
          }
        />

        {staleError ? (
          <div
            className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
            role="alert"
          >
            <span className="flex items-center gap-2">
              <Icon
                icon="lucide:alert-circle"
                className="text-destructive size-4"
                aria-hidden
              />
              Couldn&apos;t refresh API keys. Showing the last loaded settings.
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={retry}
              disabled={keysQuery.isFetching}
            >
              {keysQuery.isFetching ? "Retrying…" : "Retry"}
            </Button>
          </div>
        ) : null}

        {isLoading ? (
          <KeysSkeleton />
        ) : failed ? (
          <div className="bg-card rounded-xl border shadow-sm">
            <ErrorState
              title="Couldn't load API keys"
              description="Nothing was changed. Try again in a moment."
              onRetry={retry}
            />
          </div>
        ) : live.length === 0 ? (
          <div className="bg-card rounded-xl border shadow-sm">
            <EmptyState
              icon={
                <Icon icon="lucide:key-round" className="size-10" aria-hidden />
              }
              title={revoked.length ? "No active API keys" : "No API keys yet"}
              description="Create a key, paste it into Claude or another MCP client, and ask questions about your data."
              action={{
                label: "Create API key",
                onClick: () => setCreateOpen(true),
              }}
            />
          </div>
        ) : (
          renderCards(live)
        )}

        {revoked.length ? (
          <Collapsible className="flex flex-col gap-4">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="group w-fit">
                <Icon
                  icon="lucide:chevron-right"
                  className="size-4 transition-transform group-data-[state=open]:rotate-90"
                  aria-hidden
                />
                {revoked.length} revoked {revoked.length === 1 ? "key" : "keys"}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>{renderCards(revoked)}</CollapsibleContent>
          </Collapsible>
        ) : null}
      </div>

      <SectionCard
        title="Connect a client"
        description="Point any MCP client at this server with one of the keys above."
        className="h-auto"
      >
        <ConnectGuide />
      </SectionCard>

      <CreateKeyDialog
        open={createOpen}
        domains={domains}
        onOpenChange={setCreateOpen}
        onCreated={setRevealed}
      />
      <RevealDialog revealed={revealed} onClose={() => setRevealed(null)} />
      <RenameDialog
        target={renameTarget}
        onClose={() => setRenameTarget(null)}
      />
      <UsageLogDialog apiKey={logKey} onClose={() => setLogKey(null)} />

      <ConfirmDialog
        open={!!regenerateTarget}
        onOpenChange={(open) =>
          !open && !regenerate.isPending && setRegenerateTarget(null)
        }
        title={`Regenerate the key for ${regenerateTarget?.key.name ?? ""}?`}
        description="You'll get a new key with the same access."
        cascadeItems={[
          "The current key stops working immediately.",
          "Every client using it needs the new key.",
          "The usage log is kept.",
        ]}
        confirmLabel="Regenerate key"
        isConfirming={regenerate.isPending}
        onConfirm={confirmRegenerate}
        onCloseAutoFocus={restoreFocus(regenerateTarget)}
      />

      <ConfirmDialog
        open={!!revokeTarget}
        onOpenChange={(open) =>
          !open && !revoke.isPending && setRevokeTarget(null)
        }
        title={`Revoke ${revokeTarget?.key.name ?? ""}?`}
        description="This can't be undone."
        cascadeItems={[
          "Clients using this key lose access immediately.",
          "The key can't be turned back on; create a new one if you need access again.",
          "The usage log is kept.",
        ]}
        confirmLabel="Revoke key"
        confirmVariant="destructive"
        isConfirming={revoke.isPending}
        onConfirm={confirmRevoke}
        onCloseAutoFocus={(e) => {
          // A revoked card loses its menu, so focus falls back to the page's main action.
          if (revokeTarget?.returnFocus?.isConnected)
            return restoreFocus(revokeTarget)(e);
          e.preventDefault();
          createRef.current?.focus();
        }}
      />

      <ConfirmDialog
        open={!!piiTarget}
        onOpenChange={(open) => !open && setPiiTarget(null)}
        title={`Show personal data to ${piiTarget?.name ?? ""}?`}
        description="The AI client using this key will receive customer details unmasked."
        cascadeItems={[
          "Names, phone numbers, emails and Instagram or Discord handles are sent as they are.",
          "They can also be used to filter and group, e.g. to look up one customer.",
          "Passwords, tokens, payment links and bank account numbers are never sent.",
        ]}
        confirmLabel="Show personal data"
        onConfirm={confirmPii}
      />
    </section>
  );
}
