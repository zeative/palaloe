"use client";

import {
  CALL_LANGUAGE_AUTO,
  CALL_LANGUAGES,
  HEARS_EARLY,
  SPEAKER_CAN,
  type TCallInterrupt,
  type TCallPause,
  type TCallSettings,
  type TCallThinking,
  earRef,
  parseEarRef,
} from "@palaloe/contracts";
import { useId, useState } from "react";
import { ModelPicker } from "@/components/model-picker";
import { Section } from "@/components/page";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { type useTimeCall, useVoiceModels } from "@/services/voices";
import { useCanEdit } from "@/stores/auth";
import { FIELD, GroupName, ModelItem, Row, type TCallsPart } from "./rows";

const AUTO = "auto";

const THINKING: { value: TCallThinking; label: string }[] = [
  { value: "off", label: "No" },
  { value: "little", label: "A little" },
  { value: "normal", label: "Normal" },
];
const INTERRUPTS: { value: TCallInterrupt; label: string }[] = [
  { value: "easily", label: "Easily" },
  { value: "normal", label: "Normal" },
  { value: "never", label: "Never" },
];
const PAUSES: { value: TCallPause; label: string }[] = [
  { value: "short", label: "Short" },
  { value: "normal", label: "Normal" },
  { value: "long", label: "Long" },
];
const names = new Intl.DisplayNames(["en"], { type: "language" });
const LANGUAGES = CALL_LANGUAGES.map((code) => ({
  code,
  name: names.of(code) ?? code,
})).toSorted((a, b) => a.name.localeCompare(b.name));

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

type TTrial = ReturnType<typeof useTimeCall>;

/** How it listens and answers, and how long it lets them wait. */
export function Conversation({
  data,
  speaker,
  onChange: change,
  trial,
}: TCallsPart & { trial: TTrial }) {
  const canEdit = useCanEdit();
  const { calls } = data.voice;
  const models = useVoiceModels();
  const can = SPEAKER_CAN[speaker];
  const ear = calls.ear ? parseEarRef(calls.ear) : null;
  // Whoever was chosen may be gone: then whoever speaks hears.
  const hears = data.voice.connections.some(({ id }) => id === ear?.provider)
    ? ear?.provider
    : speaker;

  return (
    <Section
      id="conversation"
      title="Conversation"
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
          <Row label="Can be interrupted">
            <Segmented
              label="Can be interrupted"
              options={INTERRUPTS}
              value={calls.interrupt}
              disabled={!canEdit}
              onChange={(interrupt) => change({ interrupt })}
            />
          </Row>
        )}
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
      </fieldset>
    </Section>
  );
}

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

/** What came of asking it something: the wait, and what of it took how long. */
function Trial({ trial }: { trial: TTrial }) {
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
