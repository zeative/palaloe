"use client";

import {
  AI_PROVIDERS,
  AI_PROVIDER_INFO,
  type TAiProviders,
  VOICE_PROVIDERS,
  parseModelRef,
} from "@palaloe/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useProviderDialog } from "@/components/ai/provider-dialog";
import { ProviderTiles } from "@/components/ai/provider-tiles";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { ModelPicker } from "@/components/model-picker";
import { Page, Section } from "@/components/page";
import { ProviderLogo } from "@/components/provider-logo";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import { updateAiGlobalConfig } from "@/services/ai-global-config";
import {
  modelName,
  useAiProviders,
  useProviderActions,
} from "@/services/ai-providers";
import { useCanEdit, useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { cn } from "@/utils/classname";

/** The model everything runs on, and the key of everyone who has one. */
export function ModelsView() {
  const { data, isError, refetch } = useAiProviders();
  const mayConnect = useMay()("connections", "edit");
  const [dialog, connect] = useProviderDialog();
  if (isError && !data)
    return (
      <Page narrow>
        <ErrorState
          title={t("Couldn't load the providers")}
          onRetry={() => void refetch()}
        />
      </Page>
    );
  const tiles = { data, onOpen: mayConnect ? connect : undefined };
  return (
    <Page narrow>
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
      <Section id="keys" title={t("Providers")} className="border-t">
        <ProviderTiles providers={AI_PROVIDERS} {...tiles} />
      </Section>
      <Section id="voices" title={t("Voices")}>
        <ProviderTiles providers={VOICE_PROVIDERS} {...tiles} />
      </Section>
      {dialog}
    </Page>
  );
}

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
      toast.error(t("Couldn't change the model"), {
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
                ? t("No model yet")
                : t("Connect a provider")}
          </h2>
          <p className="text-muted-foreground truncate text-sm" role="status">
            {test.isPending ? (
              t("Asking it something…")
            ) : test.data ? (
              <span className="flex items-center gap-1.5">
                <StatusGlyph shape="done" />
                <span className="truncate">
                  {t("“{reply}” in {seconds}s", {
                    reply: test.data.reply,
                    seconds: (test.data.ms / 1000).toFixed(1),
                  })}
                </span>
              </span>
            ) : test.error ? (
              <span className="flex items-center gap-1.5">
                <StatusGlyph shape="failed" />
                {(test.error as unknown as TApiError).message}
              </span>
            ) : chosen && data.ready ? (
              chosen.provider === "custom" ? (
                t("Runs on your own server")
              ) : (
                t("Runs on {name}", {
                  name: AI_PROVIDER_INFO[chosen.provider].name,
                })
              )
            ) : (
              t("With your own key")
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
                {t("Try it")}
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
                    {data.ready ? t("Change") : t("Choose a model")}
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
