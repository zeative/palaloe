"use client";

import {
  AI_PROVIDER_INFO,
  CALL_SPEED,
  modelCan,
  PLAIN_TONE,
  type TAiProviders,
  type TCallTone,
  type TProvider,
  type TVoiceModel,
  VOICE_AUTO,
  voiceRef,
} from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { Section } from "@/components/page";
import { ProviderLogo } from "@/components/provider-logo";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VoicePicker } from "@/components/voice-picker";
import { inWords, t } from "@/i18n";
import { useChooseVoice, useTryVoice, useVoiceModels } from "@/services/voices";
import { useCanEdit } from "@/stores/auth";
import {
  FIELD,
  GroupName,
  ModelItem,
  Row,
  SliderRow,
  type TCallsPart,
} from "./rows";

const AUTO = "auto";

const TONE = inWords((): Record<keyof TCallTone, string> => ({
  stability: t("Stability"),
  similarity: t("Similarity"),
  style: t("Style"),
}));

/** What it sounds like. */
export function Voice({
  data,
  speaker,
  onChange: change,
  onConnect,
}: TCallsPart & {
  /** Left out for whoever may not. */
  onConnect?: (provider: TProvider) => void;
}) {
  const canEdit = useCanEdit();
  const { calls } = data.voice;
  const models = useVoiceModels();
  const speech = models.data?.speech.find((one) => one.speaker === speaker);
  const can = modelCan(speaker, calls.speech[speaker] ?? speech?.usual ?? null);
  return (
    <Section id="voice" title={t("Voice")}>
      <SpeaksWith data={data} onConnect={onConnect} />
      <fieldset disabled={!canEdit} className="contents">
        {can.isModel ? null : (
          <Row label={t("Speaks with")}>
            <Select
              value={calls.speech[speaker] ?? AUTO}
              disabled={!canEdit}
              onValueChange={(next) => {
                const { [speaker]: _old, ...others } = calls.speech;
                change({
                  speech:
                    next === AUTO ? others : { ...others, [speaker]: next },
                });
              }}
            >
              <SelectTrigger className={FIELD} aria-label={t("Speaks with")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUTO}>{t("Automatic")}</SelectItem>
                <SelectGroup>
                  <GroupName provider={speaker} />
                  {withChosen(speech?.models, calls.speech[speaker]).map(
                    (one) => (
                      <ModelItem key={one.id} value={one.id} model={one} />
                    ),
                  )}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Row>
        )}

        {can.speed ? (
          <SliderRow
            key={`speed ${calls.speed}`}
            label={t("Speed")}
            {...CALL_SPEED}
            value={calls.speed}
            show={(value) => `${value.toFixed(2)}×`}
            disabled={!canEdit}
            onSave={(speed) => change({ speed })}
          />
        ) : null}
        {can.tone.map((part) => (
          <SliderRow
            key={`${part} ${calls.tone?.[part]}`}
            label={TONE()[part]}
            min={0}
            max={1}
            value={(calls.tone ?? PLAIN_TONE)[part]}
            show={(value) => `${Math.round(value * 100)}%`}
            disabled={!canEdit}
            onSave={(value) =>
              change({ tone: { ...(calls.tone ?? PLAIN_TONE), [part]: value } })
            }
          />
        ))}
      </fieldset>
    </Section>
  );
}

/** One that is not on the list, or the list is not here yet, still has a name. */
const withChosen = (models: TVoiceModel[] = [], chosen?: string) =>
  chosen && !models.some(({ id }) => id === chosen)
    ? [...models, { id: chosen, name: chosen }]
    : models;

/** What the AI sounds like on the phone, and choosing another. */
function SpeaksWith({
  data,
  onConnect,
}: {
  data: TAiProviders;
  onConnect?: (provider: TProvider) => void;
}) {
  const canEdit = useCanEdit();
  const { choice, now } = data.voice;
  const choose = useChooseVoice();
  const hello = useTryVoice();
  if (!now) return null;
  const { name } = AI_PROVIDER_INFO[now.speaker];
  const ref = now.voice && voiceRef(now.speaker, now.voice);
  const isPlaying = !!ref && hello.now?.voice === ref;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <span className="bg-muted grid size-9 shrink-0 place-items-center rounded-xl">
        <ProviderLogo provider={now.speaker} className="size-[1.125rem]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{now.name ?? name}</span>
        <span className="text-muted-foreground truncate text-xs">
          {choice === VOICE_AUTO ? t("Automatic") : name}
        </span>
      </span>
      {canEdit ? (
        <span className="flex items-center gap-2 max-sm:w-full max-sm:*:flex-1">
          {ref ? (
            <Button
              variant="outline"
              size="sm"
              isLoading={isPlaying && hello.now?.isLoading}
              onClick={() => void hello.play(ref)}
            >
              <Icon
                icon={isPlaying ? "solar:stop-bold" : "solar:play-bold"}
                className="size-3"
                aria-hidden
              />
              {isPlaying ? t("Stop") : t("Listen")}
            </Button>
          ) : null}
          <VoicePicker
            value={choice}
            onChange={(next) => next !== choice && choose.mutate(next)}
            onConnect={onConnect}
            trigger={
              <Button variant="outline" size="sm" isLoading={choose.isPending}>
                {t("Change")}
              </Button>
            }
          />
        </span>
      ) : null}
    </div>
  );
}
