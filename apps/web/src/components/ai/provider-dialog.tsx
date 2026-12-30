"use client";

import {
  AI_PROVIDER_INFO,
  type TAiProviderConnection,
  type TProvider,
  isVoiceProvider,
} from "@palaloe/contracts";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { ProviderLogo } from "@/components/provider-logo";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { said, t, tn } from "@/i18n";
import {
  connectionOf,
  useAiProviders,
  useProviderActions,
} from "@/services/ai-providers";
import type { TApiError } from "@/utils/api";

/** The dialog of one provider at a time, and what opens it. */
export function useProviderDialog() {
  const { data } = useAiProviders();
  const [open, setOpen] = useState<TProvider | null>(null);
  const close = () => setOpen(null);
  const dialog = open ? (
    <ProviderDialog
      key={open}
      provider={open}
      connection={data ? connectionOf(data, open) : undefined}
      onClose={close}
      onConnected={close}
    />
  ) : null;
  return [dialog, setOpen] as const;
}

/** Connects one provider: paste a key, and it is checked before it is kept. */
function ProviderDialog({
  provider,
  connection,
  onClose,
  onConnected,
}: {
  provider: TProvider;
  connection?: TAiProviderConnection<TProvider>;
  onClose: () => void;
  /** With the model to suggest choosing next, if one is still needed. */
  onConnected: () => void;
}) {
  const { name, keyUrl } = AI_PROVIDER_INFO[provider];
  const own = provider === "custom";
  const { connect, disconnect } = useProviderActions();
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(connection?.baseUrl ?? "");
  const [asking, setAsking] = useState(false);
  const onServer = connection?.source === "server";
  const errors = (connect.error as TApiError | null)?.errors ?? [];
  const errorOn = (field: string) =>
    errors.find((error) => error.field === field)?.message;
  const failed = connect.error
    ? (connect.error as unknown as TApiError).message
    : null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    connect.mutate(
      {
        id: provider,
        ...(key.trim() ? { key: key.trim() } : {}),
        ...(own ? { baseUrl: baseUrl.trim() } : {}),
      },
      {
        onSuccess: (data) => {
          const now = connectionOf(data, provider);
          toast.success(
            now?.models.length
              ? tn(
                  now.models.length,
                  "{name} connected, {n} model",
                  "{name} connected, {n} models",
                  { name },
                )
              : t("{name} connected", { name }),
          );
          onConnected();
        },
      },
    );
  };

  const unchanged =
    !key.trim() && (!own || baseUrl.trim() === (connection?.baseUrl ?? ""));

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => !open && !connect.isPending && onClose()}
      >
        <DialogContent className="max-w-md" aria-describedby={undefined}>
          <DialogHeader className="flex-row items-center gap-2.5">
            <ProviderLogo provider={provider} className="size-5" />
            <DialogTitle>{name}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            {connection ? (
              <p className="flex items-center gap-2 text-sm">
                <StatusGlyph shape={connection.problem ? "failed" : "done"} />
                {(connection.problem && said(connection.problem)) ??
                  (onServer
                    ? t("Connected with the key on the server")
                    : connection.keyHint
                      ? t("Connected with the key ending in {end}", {
                          end: connection.keyHint,
                        })
                      : t("Connected"))}
              </p>
            ) : null}
            {own ? (
              <Field
                id="provider-url"
                label={t("Address")}
                error={errorOn("baseUrl")}
              >
                <Input
                  id="provider-url"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="http://localhost:11434/v1"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                />
              </Field>
            ) : null}
            <Field
              id="provider-key"
              label={connection?.keyHint ? t("New API key") : t("API key")}
              optional={own}
              error={errorOn("key")}
              hint={own ? t("Anything with OpenAI's API, like Ollama.") : null}
              action={
                keyUrl ? (
                  <a
                    href={keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs"
                  >
                    {t("Get a key")}
                    <Icon
                      icon="solar:arrow-right-up-linear"
                      className="size-3"
                      aria-hidden
                    />
                  </a>
                ) : null
              }
            >
              <Input
                id="provider-key"
                type="password"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder={
                  connection?.keyHint
                    ? `••••••••${connection.keyHint}`
                    : t("Paste it here")
                }
                autoComplete="off"
                data-1p-ignore
                data-lpignore="true"
                autoFocus={!own}
              />
            </Field>
            {failed && !errorOn("key") && !errorOn("baseUrl") ? (
              <p
                role="alert"
                className="text-destructive flex items-center gap-1.5 text-sm"
              >
                <StatusGlyph shape="failed" />
                {failed}
              </p>
            ) : null}
            <DialogFooter className="items-center">
              {connection && !onServer ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive mr-auto -ml-2"
                  onClick={() => setAsking(true)}
                >
                  {t("Disconnect")}
                </Button>
              ) : null}
              <Button
                type="submit"
                size="sm"
                isLoading={connect.isPending}
                disabled={!connection && unchanged}
              >
                {connection && unchanged ? t("Check again") : t("Connect")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("Disconnect {name}?", { name })}
        description={
          isVoiceProvider(provider)
            ? t("Calls go on with another voice, if there is one.")
            : t("Agents on its models go back to the default.")
        }
        confirmLabel={t("Disconnect")}
        confirmVariant="destructive"
        isConfirming={disconnect.isPending}
        onConfirm={async () => {
          try {
            await disconnect.mutateAsync(provider);
            setAsking(false);
            onClose();
          } catch (error) {
            toast.error((error as TApiError).message);
          }
        }}
      />
    </>
  );
}
