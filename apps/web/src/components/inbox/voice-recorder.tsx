"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { webmToOgg } from "@/utils/ogg";

/** Best first. What Safari made before it knew WebM goes out as a music file. */
const KINDS = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4"];
const MAX_SECONDS = 15 * 60;

export const canRecord = () =>
  typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices;

/** The recording as a file WhatsApp takes, and whether it is a voice message. */
async function toFile(
  recorded: Blob,
): Promise<{ file: File; isVoice: boolean }> {
  const kind = recorded.type.split(";")[0];
  if (kind === "audio/mp4")
    return {
      file: new File([recorded], "recording.m4a", { type: "audio/mp4" }),
      isVoice: false,
    };
  const bytes = new Uint8Array(await recorded.arrayBuffer());
  return {
    file: new File(
      [kind === "audio/webm" ? webmToOgg(bytes) : bytes],
      "voice.ogg",
      {
        type: "audio/ogg",
      },
    ),
    isVoice: true,
  };
}

/** Records from the moment it is on screen, until it is sent or thrown away. */
export function VoiceRecorder({
  onDone,
  onCancel,
}: {
  onDone: (recorded: { file: File; isVoice: boolean }) => Promise<void>;
  onCancel: () => void;
}) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let isOver = false;
    navigator.mediaDevices
      .getUserMedia({ audio: { channelCount: 1, noiseSuppression: true } })
      .then((microphone) => {
        stream = microphone;
        if (isOver)
          return microphone.getTracks().forEach((track) => track.stop());
        recorder.current = new MediaRecorder(microphone, {
          mimeType: KINDS.find((kind) => MediaRecorder.isTypeSupported(kind)),
          audioBitsPerSecond: 24_000,
        });
        recorder.current.start();
        setSeconds(0);
      })
      .catch(() => {
        toast.error(t("Your browser didn't allow the microphone."));
        cancel.current();
      });
    return () => {
      isOver = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const isRecording = seconds !== null && !isSending;
  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => setSeconds((s) => (s ?? 0) + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const send = () => {
    const active = recorder.current;
    if (!active) return;
    setIsSending(true);
    active.ondataavailable = async ({ data }) => {
      try {
        await onDone(await toFile(data));
      } catch {
        toast.error(t("The recording could not be sent. Try again."));
      }
      onCancel();
    };
    active.stop();
  };

  return (
    <div className="flex h-24 items-center gap-3 px-3 max-md:h-13 max-md:px-1">
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground hover:text-destructive size-9 rounded-full"
        aria-label={t("Throw the recording away")}
        disabled={isSending}
        onClick={onCancel}
      >
        <Icon icon="solar:trash-bin-minimalistic-linear" className="size-5" />
      </Button>
      <span className="flex flex-1 items-center gap-2.5 text-sm" role="status">
        <span className="bg-destructive size-2.5 animate-pulse rounded-full" />
        {seconds === null ? (
          t("Allow the microphone")
        ) : (
          <span className="font-medium tabular-nums">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
        )}
        {seconds !== null && seconds > MAX_SECONDS ? (
          <span className="text-destructive text-xs">
            {t("Send it: this is long")}
          </span>
        ) : null}
      </span>
      <Button
        size="icon"
        className="size-9 rounded-full"
        aria-label={t("Send the voice message")}
        disabled={!seconds}
        isLoading={isSending}
        onClick={send}
      >
        {isSending ? null : (
          <Icon icon="solar:arrow-up-linear" className="size-5" />
        )}
      </Button>
    </div>
  );
}
