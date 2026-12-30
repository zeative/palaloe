"use client";

import {
  AI_PROVIDER_INFO,
  EMBEDDINGS_AUTO,
  EMBEDDINGS_OFF,
  type TAiProviders,
  type TProvider,
  parseModelRef,
} from "@palaloe/contracts";
import { useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { ModelPicker } from "@/components/model-picker";
import { Section } from "@/components/page";
import { ProviderLogo } from "@/components/provider-logo";
import { TryKnowledge } from "@/components/try-knowledge";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { modelName, useProviderActions } from "@/services/ai-providers";
import { useCanEdit } from "@/stores/auth";
import type { TApiError } from "@/utils/api";

/** What the knowledge base is searched with: a model of its own, or the words. */
export function SearchedWith({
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
        toast.error(t("Couldn't use this model"), {
          description: (error as unknown as TApiError).message,
        }),
    });
  };

  return (
    <Section
      id="knowledge"
      title={t("Knowledge")}
      // Goes on with what the form under it has about it.
      className="border-b-0 pb-2! md:pb-2!"
    >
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
            {model ? modelName(model, data) : t("By words")}
          </span>
          <span className="text-muted-foreground truncate text-xs">
            {choice === EMBEDDINGS_AUTO
              ? t("Automatic")
              : provider
                ? AI_PROVIDER_INFO[provider].name
                : t("No model")}
          </span>
        </span>
        <span className="flex items-center gap-2 max-sm:w-full max-sm:*:flex-1">
          <Button variant="outline" size="sm" onClick={() => setTrying(true)}>
            {t("Try it")}
          </Button>
          {canEdit ? (
            <ModelPicker
              of="embeddings"
              value={choice === EMBEDDINGS_AUTO ? null : choice}
              onChange={choose}
              emptyLabel={t("Automatic")}
              others={[{ value: EMBEDDINGS_OFF, label: t("By words") }]}
              onConnect={onConnect}
              trigger={
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={chooseEmbeddings.isPending}
                >
                  {t("Change")}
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
