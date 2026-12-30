"use client";

import type { TChangeCallSettingsRequest } from "@palaloe/contracts";
import { useProviderDialog } from "@/components/ai/provider-dialog";
import { ProviderTiles, SPEAKING } from "@/components/ai/provider-tiles";
import { ErrorState } from "@/components/error-state";
import { Page, Section } from "@/components/page";
import { t } from "@/i18n";
import { useAiProviders } from "@/services/ai-providers";
import { useChangeCalls, useTimeCall } from "@/services/voices";
import { useMay } from "@/stores/auth";
import { Conversation } from "./conversation";
import { PicksUp } from "./picks-up";
import { Voice } from "./voice";

/** The AI on the phone: where it picks up, its voice, and how it talks. */
export function CallsView() {
  const { data, isError, refetch } = useAiProviders();
  const mayConnect = useMay()("connections", "edit");
  const [dialog, connect] = useProviderDialog();
  const save = useChangeCalls();
  const trial = useTimeCall();
  const change = (next: TChangeCallSettingsRequest) => {
    trial.reset();
    save.mutate(next);
  };
  const speaker = data?.voice.now?.speaker;

  return (
    <Page narrow>
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load the settings")}
          onRetry={() => void refetch()}
        />
      ) : (
        <>
          <PicksUp />
          {data && speaker ? (
            <>
              <Voice
                data={data}
                speaker={speaker}
                onChange={change}
                onConnect={mayConnect ? connect : undefined}
              />
              <Conversation
                data={data}
                speaker={speaker}
                onChange={change}
                trial={trial}
              />
            </>
          ) : (
            // Nobody to speak: whoever is connected first does.
            <Section id="voice" title={t("Give it a voice")}>
              <ProviderTiles
                providers={SPEAKING}
                data={data}
                onOpen={mayConnect ? connect : undefined}
              />
            </Section>
          )}
        </>
      )}
      {dialog}
    </Page>
  );
}
