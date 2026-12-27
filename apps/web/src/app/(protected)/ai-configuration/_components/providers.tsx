"use client";

import {
  AI_PROVIDERS,
  AI_PROVIDER_INFO,
  EMBEDDINGS_AUTO,
  EMBEDDINGS_OFF,
  type TAiProviders,
  type TProvider,
  VOICE_PROVIDERS,
  parseModelRef,
} from "@palaloe/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { ModelPicker } from "@/components/model-picker";
import { Section } from "@/components/page";
import { ProviderLogo } from "@/components/provider-logo";
import { StatusGlyph } from "@/components/status";
import { TryKnowledge } from "@/components/try-knowledge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { updateAiGlobalConfig } from "@/services/ai-global-config";
import {
  connectionOf,
  modelName,
  useAiProviders,
  useProviderActions,
} from "@/services/ai-providers";
import { useCanEdit, useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { OnCalls } from "./on-calls";
import { ProviderDialog } from "./provider-dialog";
import { SpeaksWith } from "./speaks-with";

/** What the AI runs on, and whether it answers: one real question says so. */
function RunsOn({ data }: { data: TAiProviders }) {
  const canEdit = useCanEdit();
  const client = useQueryClient();
  const { test } = useProviderActions();
  const [saving, setSaving] = useState<string | null>(null);
  const ref = saving ?? data.defaultModel;
  const chosen = parseModelRef(ref);
  const connected = data.connections.length > 0;

  const choose = async (next: string | null) => {
    if (!next || next === ref) return;
    setSaving(next);
    test.reset();
    try {
      await updateAiGlobalConfig({ defaultModel: next });
      await Promise.all(
        ["ai-providers", "ai-global-config", "onboarding"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    } catch (error) {
      toast.error("Couldn't change the model", {
        description: (error as TApiError).message,
      });
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="px-(--gutter) pt-6 pb-8">
      <div className="flex flex-wrap items-center gap-4">
        <span
          className={cn(
            "grid size-14 shrink-0 place-items-center rounded-2xl",
            data.ready
              ? "bg-foreground text-background"
              : "texture-dots border-input text-subtle-foreground border border-dashed",
          )}
        >
          {chosen && data.ready ? (
            <ProviderLogo provider={chosen.provider} className="size-7" />
          ) : (
            <Icon icon="solar:cpu-bolt-linear" className="size-6" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display truncate text-2xl leading-8 font-bold tracking-[-0.03em]">
            {data.ready || saving
              ? modelName(ref, data)
              : connected
                ? "No model yet"
                : "Connect a provider"}
          </h2>
          <p className="text-muted-foreground truncate text-sm" role="status">
            {test.isPending ? (
              "Asking it something…"
            ) : test.data ? (
              <span className="flex items-center gap-1.5">
                <StatusGlyph shape="done" />
                <span className="truncate">
                  “{test.data.reply}” in {(test.data.ms / 1000).toFixed(1)}s
                </span>
              </span>
            ) : test.error ? (
              <span className="flex items-center gap-1.5">
                <StatusGlyph shape="failed" />
                {(test.error as unknown as TApiError).message}
              </span>
            ) : chosen && data.ready ? (
              chosen.provider === "custom" ? (
                "Runs on your own server"
              ) : (
                `Runs on ${AI_PROVIDER_INFO[chosen.provider].name}`
              )
            ) : (
              "With your own key"
            )}
          </p>
        </div>
        {connected ? (
          <div className="flex shrink-0 items-center gap-2 max-sm:basis-full">
            {data.ready && canEdit ? (
              <Button
                variant="outline"
                size="sm"
                isLoading={test.isPending}
                onClick={() => test.mutate(ref)}
              >
                Try it
              </Button>
            ) : null}
            {canEdit ? (
              <ModelPicker
                value={data.defaultModel || null}
                onChange={(next) => void choose(next)}
                trigger={
                  <Button
                    variant={data.ready ? "outline" : "default"}
                    size="sm"
                    isLoading={saving !== null}
                  >
                    {data.ready ? "Change" : "Choose a model"}
                  </Button>
                }
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** What the knowledge base is searched with: a model of its own, or the words. */
function SearchedWith({
  data,
  onConnect,
}: {
  data: TAiProviders;
  /** Left out for whoever may not. */
  onConnect?: (provider: TProvider) => void;
}) {
  const canEdit = useCanEdit();
  const { chooseEmbeddings } = useProviderActions();
  const [trying, setTrying] = useState(false);
  const { choice, model } = data.search;
  const provider = model ? parseModelRef(model)?.provider : undefined;

  const choose = (next: string | null) => {
    const to = next ?? EMBEDDINGS_AUTO;
    if (to === choice) return;
    chooseEmbeddings.mutate(to, {
      onError: (error) =>
        toast.error("Couldn't use this model", {
          description: (error as unknown as TApiError).message,
        }),
    });
  };

  return (
    <Section title="Knowledge search" className="border-t">
      <div className="flex flex-wrap items-center gap-3">
        <span className="bg-muted grid size-9 shrink-0 place-items-center rounded-xl">
          {provider ? (
            <ProviderLogo provider={provider} className="size-[1.125rem]" />
          ) : (
            <Icon
              icon="solar:magnifier-linear"
              className="size-[1.125rem]"
              aria-hidden
            />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">
            {model ? modelName(model, data) : "By words"}
          </span>
          <span className="text-muted-foreground truncate text-xs">
            {choice === EMBEDDINGS_AUTO
              ? "Automatic"
              : provider
                ? AI_PROVIDER_INFO[provider].name
                : "No model"}
          </span>
        </span>
        <span className="flex items-center gap-2 max-sm:w-full max-sm:*:flex-1">
          <Button variant="outline" size="sm" onClick={() => setTrying(true)}>
            Try it
          </Button>
          {canEdit ? (
            <ModelPicker
              of="embeddings"
              value={choice === EMBEDDINGS_AUTO ? null : choice}
              onChange={choose}
              emptyLabel="Automatic"
              others={[{ value: EMBEDDINGS_OFF, label: "By words" }]}
              onConnect={onConnect}
              trigger={
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={chooseEmbeddings.isPending}
                >
                  Change
                </Button>
              }
            />
          ) : null}
        </span>
      </div>
      {trying ? <TryKnowledge onClose={() => setTrying(false)} /> : null}
    </Section>
  );
}

function ProviderTile({
  provider,
  data,
  disabled,
  onOpen,
}: {
  provider: TProvider;
  data: TAiProviders;
  disabled: boolean;
  onOpen: () => void;
}) {
  const connection = connectionOf(data, provider);
  const { name } = AI_PROVIDER_INFO[provider];
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onOpen}
        className={cn(
          "focus-visible:ring-ring/50 enabled:hover:border-subtle-foreground/50 flex h-14 w-full items-center gap-3 rounded-xl border px-3.5 text-left transition-[background-color,border-color] duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none",
          connection ? "border-input" : "text-muted-foreground",
        )}
      >
        <ProviderLogo provider={provider} />
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-sm font-medium",
            connection && "text-foreground",
          )}
        >
          {name}
        </span>
        {connection ? (
          <StatusGlyph
            shape={connection.problem ? "failed" : "done"}
            className="size-[1.125rem]"
          />
        ) : disabled ? null : (
          <Icon
            icon="solar:add-linear"
            className="text-subtle-foreground size-4"
            aria-hidden
          />
        )}
        <span className="sr-only">
          {connection ? "Connected" : "Not connected"}
        </span>
      </button>
    </li>
  );
}

export function Providers() {
  const { data, isError, refetch } = useAiProviders();
  const [open, setOpen] = useState<TProvider | null>(null);
  const readOnly = !useMay()("connections", "edit");
  if (isError && !data)
    return (
      <ErrorState
        title="Couldn't load the providers"
        onRetry={() => void refetch()}
        className="flex-none"
      />
    );
  const tilesOf = (providers: readonly TProvider[]) => (
    <ul className="grid grid-cols-2 gap-2 @2xl:grid-cols-3">
      {providers.map((provider) =>
        data ? (
          <ProviderTile
            key={provider}
            provider={provider}
            data={data}
            disabled={readOnly}
            onOpen={() => setOpen(provider)}
          />
        ) : (
          <li key={provider}>
            <Skeleton className="h-14 w-full rounded-xl" />
          </li>
        ),
      )}
    </ul>
  );
  return (
    <>
      {data ? (
        <RunsOn data={data} />
      ) : (
        <div className="flex items-center gap-4 px-(--gutter) pt-6 pb-8">
          <Skeleton className="size-14 rounded-2xl" />
          <div className="flex flex-col gap-2.5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-3.5 w-32" />
          </div>
        </div>
      )}
      <Section title="Providers" className="border-t">
        {tilesOf(AI_PROVIDERS)}
      </Section>
      <Section title="Voice" className="border-t">
        {data ? <SpeaksWith data={data} /> : null}
        {tilesOf(VOICE_PROVIDERS)}
      </Section>
      {data?.voice.now ? (
        <OnCalls data={data} speaker={data.voice.now.speaker} />
      ) : null}
      {data ? (
        <SearchedWith data={data} onConnect={readOnly ? undefined : setOpen} />
      ) : null}
      {open ? (
        <ProviderDialog
          key={open}
          provider={open}
          connection={data ? connectionOf(data, open) : undefined}
          onClose={() => setOpen(null)}
          onConnected={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
