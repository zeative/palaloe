"use client";

import {
  AI_PROVIDER_INFO,
  CALL_LANGUAGE_AUTO,
  CALL_LANGUAGES,
  CALL_SPEED,
  HEARS_EARLY,
  PLAIN_TONE,
  SPEAKER_CAN,
  type TAiProviders,
  type TCallPause,
  type TCallSettings,
  type TCallThinking,
  type TCallTone,
  type TChangeCallSettingsRequest,
  type TSpeaker,
  type TVoiceModel,
  earRef,
  parseEarRef,
} from "@palaloe/contracts";
import { useId, useState } from "react";
import { ModelPicker } from "@/components/model-picker";
import { Section } from "@/components/page";
import { ProviderLogo } from "@/components/provider-logo";
import { StatusGlyph } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useChangeCalls, useTimeCall, useVoiceModels } from "@/services/voices";
import { useCanEdit } from "@/stores/auth";

const AUTO = "auto";

const THINKING: { value: TCallThinking; label: string }[] = [
  { value: "off", label: "No" },
  { value: "little", label: "A little" },
  { value: "normal", label: "Normal" },
];
const PAUSES: { value: TCallPause; label: string }[] = [
  { value: "short", label: "Short" },
  { value: "normal", label: "Normal" },
  { value: "long", label: "Long" },
];
const TONE: Record<keyof TCallTone, string> = {
  stability: "Stability",
  similarity: "Similarity",
  style: "Style",
};

const names = new Intl.DisplayNames(["en"], { type: "language" });
const LANGUAGES = CALL_LANGUAGES.map((code) => ({
  code,
  name: names.of(code) ?? code,
})).toSorted((a, b) => a.name.localeCompare(b.name));

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

/** Everything about how the AI is on the phone, and how long it lets them wait. */
export function OnCalls({
  data,
  speaker,
}: {
  data: TAiProviders;
  speaker: TSpeaker;
}) {
  const canEdit = useCanEdit();
  const { calls } = data.voice;
  const save = useChangeCalls();
  const trial = useTimeCall();
  const models = useVoiceModels();
  const can = SPEAKER_CAN[speaker];
  const change = (next: TChangeCallSettingsRequest) => {
    trial.reset();
    save.mutate(next);
  };

  const speech = models.data?.speech.find((one) => one.speaker === speaker);
  const ear = calls.ear ? parseEarRef(calls.ear) : null;
  // Whoever was chosen may be gone: then whoever speaks hears.
  const hears = data.voice.connections.some(({ id }) => id === ear?.provider)
    ? ear?.provider
    : speaker;

  return (
    <Section
      title="On calls"
      className="border-t"
      action={
        canEdit ? (
          <Button
            variant="outline"
            size="sm"
            isLoading={trial.isPending}
            onClick={() => trial.mutate()}
          >
            Time an answer
          </Button>
        ) : null
      }
    >
      <Trial trial={trial} />
      <fieldset disabled={!canEdit} className="contents">
        <FirstWords
          key={calls.greeting}
          value={calls.greeting}
          onSave={(greeting) => change({ greeting })}
        />
        <Row label="Language">
          <Select
            value={calls.language}
            disabled={!canEdit}
            onValueChange={(language) =>
              change({ language: language as TCallSettings["language"] })
            }
          >
            <SelectTrigger className={FIELD} aria-label="Language">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={CALL_LANGUAGE_AUTO}>Automatic</SelectItem>
              {LANGUAGES.map(({ code, name }) => (
                <SelectItem key={code} value={code}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>

        {can.hears ? null : (
          <>
            <Row label="Hears with">
              <Select
                value={hears === ear?.provider ? (calls.ear ?? AUTO) : AUTO}
                disabled={!canEdit}
                onValueChange={(next) =>
                  change({ ear: next === AUTO ? null : next })
                }
              >
                <SelectTrigger className={FIELD} aria-label="Hears with">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={AUTO}>Automatic</SelectItem>
                  {(models.data?.ears ?? []).map(
                    ({ provider, models: all }) => (
                      <SelectGroup key={provider}>
                        <GroupName provider={provider} />
                        {all.map((one) => (
                          <ModelItem
                            key={one.id}
                            value={earRef(provider, one.id)}
                            model={one}
                          />
                        ))}
                      </SelectGroup>
                    ),
                  )}
                </SelectContent>
              </Select>
            </Row>
            <Row label="Answers with">
              <ModelPicker
                value={calls.model}
                onChange={(model) => change({ model })}
                emptyLabel="Same as in chats"
                className={`${FIELD} touch:h-11`}
              />
            </Row>
          </>
        )}
        {can.isModel ? null : (
          <Row label="Speaks with">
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
              <SelectTrigger className={FIELD} aria-label="Speaks with">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUTO}>Automatic</SelectItem>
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

        <Row label="Waits when they pause">
          <Segmented
            label="Waits when they pause"
            options={PAUSES}
            value={calls.pause}
            disabled={!canEdit}
            onChange={(pause) => change({ pause })}
          />
        </Row>
        {can.hears ? null : (
          <Row label="Thinks before it speaks">
            <Segmented
              label="Thinks before it speaks"
              options={THINKING}
              value={calls.thinking}
              disabled={!canEdit}
              onChange={(thinking) => change({ thinking })}
            />
          </Row>
        )}
        {!can.hears && HEARS_EARLY.some((one) => one === hears) ? (
          <Row label="Starts before they finish">
            <Switch
              aria-label="Starts before they finish"
              checked={calls.isEarly}
              disabled={!canEdit}
              onCheckedChange={(isEarly) => change({ isEarly })}
            />
          </Row>
        ) : null}

        {can.speed ? (
          <SliderRow
            key={`speed ${calls.speed}`}
            label="Speed"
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
            label={TONE[part]}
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

/** One width for all that open, so they stand under each other. */
const FIELD = "h-8 w-56 max-w-full";

function Row({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b py-2 last:border-b-0 last:pb-0">
      <label htmlFor={htmlFor} className="text-sm">
        {label}
      </label>
      {children}
    </div>
  );
}

const GroupName = ({ provider }: { provider: TSpeaker }) => (
  <SelectLabel className="text-subtle-foreground flex items-center gap-1.5 text-xs font-normal">
    <ProviderLogo provider={provider} className="size-3.5" />
    {AI_PROVIDER_INFO[provider].name}
  </SelectLabel>
);

const ModelItem = ({
  value,
  model: { name, isQuick },
}: {
  value: string;
  model: TVoiceModel;
}) => (
  <SelectItem value={value}>
    <span className="flex items-center gap-2">
      <span className="truncate">{name}</span>
      {isQuick ? <Badge variant="secondary">Fast</Badge> : null}
    </span>
  </SelectItem>
);

/** One that is not on the list, or the list is not here yet, still has a name. */
const withChosen = (models: TVoiceModel[] = [], chosen?: string) =>
  chosen && !models.some(({ id }) => id === chosen)
    ? [...models, { id: chosen, name: chosen }]
    : models;

function FirstWords({
  value,
  onSave,
}: {
  value: string;
  onSave: (value: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  const save = () => text.trim() !== value && onSave(text.trim());
  return (
    <Row label="First words" htmlFor={id}>
      <Input
        id={id}
        className="h-8 w-80 max-w-full max-sm:w-full"
        maxLength={300}
        placeholder="Its own"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === "Enter" && save()}
      />
    </Row>
  );
}

function SliderRow({
  label,
  min,
  max,
  value,
  show,
  disabled,
  onSave,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  show: (value: number) => string;
  disabled: boolean;
  onSave: (value: number) => void;
}) {
  const [now, setNow] = useState(value);
  return (
    <Row label={label}>
      <span className="flex items-center gap-3">
        <Slider
          className="w-40"
          aria-label={label}
          min={min}
          max={max}
          step={0.05}
          disabled={disabled}
          value={[now]}
          onValueChange={([next = now]) => setNow(next)}
          onValueCommit={([next = now]) => onSave(Number(next.toFixed(2)))}
        />
        <output className="text-muted-foreground w-13 text-right text-sm tabular-nums">
          {show(now)}
        </output>
      </span>
    </Row>
  );
}

/** What came of asking it something: the wait, and what of it took how long. */
function Trial({ trial }: { trial: ReturnType<typeof useTimeCall> }) {
  const { data, error, isPending } = trial;
  if (!data && !error && !isPending) return null;
  const parts = data?.ms.parts;
  return (
    <div
      role="status"
      className="bg-muted/60 mb-3 flex flex-col gap-3 rounded-xl px-4 py-3.5 text-sm"
    >
      {isPending ? (
        <span className="text-muted-foreground">Asking it out loud…</span>
      ) : error ? (
        <span className="flex items-center gap-2">
          <StatusGlyph shape="failed" />
          {error.message}
        </span>
      ) : data ? (
        <>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <span className="font-display text-2xl font-bold tracking-[-0.03em] tabular-nums">
              {seconds(data.ms.total)}
            </span>
            {parts
              ? (
                  [
                    ["Hears", parts.hear],
                    ["Thinks", parts.think],
                    ["Speaks", parts.speak],
                  ] as const
                ).map(([name, ms]) => (
                  <span key={name} className="text-muted-foreground">
                    {name}{" "}
                    <span className="text-foreground font-medium tabular-nums">
                      {seconds(ms)}
                    </span>
                  </span>
                ))
              : null}
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-muted-foreground">{data.heard}</p>
            <p>{data.answered}</p>
          </div>
        </>
      ) : null}
    </div>
  );
}
