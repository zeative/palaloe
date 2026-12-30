"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { t } from "@/i18n";
import { useAiProviders } from "@/services/ai-providers";
import type { TChatMessage } from "@/services/inbox";
import { useReadVoiceNote } from "@/services/voices";

const SPEEDS = [1, 1.5, 2] as const;

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** One of a customer's can be read as well, once someone wants to. */
export function VoiceMessage({ msg, src }: { msg: TChatMessage; src: string }) {
  const { data } = useAiProviders();
  const read = useReadVoiceNote(msg.conversationId, msg.id);
  const { transcript } = msg;
  const canRead = msg.sender === "USER" && data?.voice.canRead;
  return (
    <div className="max-w-76">
      <VoiceNote src={src} />
      {transcript !== null ? (
        <p className="mt-2 text-sm break-words whitespace-pre-wrap">
          {transcript || (
            <span className="text-muted-foreground">
              {t("Nothing is said in it")}
            </span>
          )}
        </p>
      ) : canRead ? (
        <button
          type="button"
          disabled={read.isPending}
          onClick={() => read.mutate()}
          className="tap text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 mt-1.5 rounded text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          {read.isPending
            ? t("Listening…")
            : read.error
              ? t("{reason}. Try again", { reason: read.error.message })
              : t("Show as text")}
        </button>
      ) : null}
    </div>
  );
}

/**
 * A voice message: play, how far, and how fast. It is fetched when someone
 * presses play, not whenever its chat is opened.
 */
export function VoiceNote({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "failed">(
    "idle",
  );
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const isPlaying = state === "playing" || state === "loading";

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (!el.paused) return el.pause();
    setState("loading");
    el.playbackRate = speed;
    el.play().catch(() => setState("failed"));
  };
  const faster = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (audio.current) audio.current.playbackRate = next;
  };

  return (
    <div className="flex w-60 max-w-full items-center gap-2.5">
      <audio
        ref={audio}
        src={src}
        preload="none"
        onPlaying={() => setState("playing")}
        onPause={() => setState("idle")}
        onEnded={() => setAt(0)}
        onError={() => setState("failed")}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onDurationChange={(event) => {
          const { duration } = event.currentTarget;
          if (Number.isFinite(duration)) setLength(duration);
        }}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={isPlaying ? t("Pause") : t("Play the voice message")}
        className="bg-foreground text-background focus-visible:ring-ring/50 grid size-9 shrink-0 place-items-center rounded-full focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        <Icon
          icon={
            state === "loading"
              ? "solar:loader-linear"
              : isPlaying
                ? "solar:pause-bold"
                : "solar:play-bold"
          }
          className={state === "loading" ? "size-4 animate-spin" : "size-4"}
          aria-hidden
        />
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <input
          type="range"
          min={0}
          max={length || 1}
          step={0.1}
          value={Math.min(at, length || 1)}
          disabled={!length}
          onChange={(event) => {
            const next = Number(event.target.value);
            setAt(next);
            if (audio.current) audio.current.currentTime = next;
          }}
          aria-label={t("Position")}
          className="track h-4 w-full"
          style={
            {
              "--at": `${length ? (at / length) * 100 : 0}%`,
            } as React.CSSProperties
          }
        />
        <span className="text-muted-foreground text-2xs leading-none tabular-nums">
          {state === "failed"
            ? t("Couldn't play it")
            : length
              ? `${clock(at)} / ${clock(length)}`
              : t("Voice message")}
        </span>
      </div>
      {length ? (
        <button
          type="button"
          onClick={faster}
          aria-label={t("Speed {speed}. Change it", { speed })}
          className="bg-foreground/[0.06] hover:bg-foreground/[0.1] focus-visible:ring-ring/50 text-2xs h-6 w-9 shrink-0 rounded-full font-semibold tabular-nums transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          {speed}×
        </button>
      ) : null}
    </div>
  );
}
