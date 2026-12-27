"use client";

import {
  AI_PROVIDER_INFO,
  type TAiProviders,
  VOICE_AUTO,
  voiceRef,
} from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { ProviderLogo } from "@/components/provider-logo";
import { Button } from "@/components/ui/button";
import { VoicePicker } from "@/components/voice-picker";
import { useChooseVoice, useTryVoice } from "@/services/voices";
import { useAuth } from "@/stores/auth";

/** What the AI sounds like on the phone, and choosing another. */
export function SpeaksWith({ data }: { data: TAiProviders }) {
  const { user } = useAuth();
  const { choice, now } = data.voice;
  const choose = useChooseVoice();
  const hello = useTryVoice();
  if (!now) return null;
  const { name } = AI_PROVIDER_INFO[now.speaker];
  const ref = now.voice && voiceRef(now.speaker, now.voice);
  const isPlaying = !!ref && hello.now?.voice === ref;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <span className="bg-muted grid size-9 shrink-0 place-items-center rounded-xl">
        <ProviderLogo provider={now.speaker} className="size-[1.125rem]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{now.name ?? name}</span>
        <span className="text-muted-foreground truncate text-xs">
          {choice === VOICE_AUTO ? "Automatic" : name}
        </span>
      </span>
      {user.role === "OWNER" ? (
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
              {isPlaying ? "Stop" : "Listen"}
            </Button>
          ) : null}
          <VoicePicker
            value={choice}
            onChange={(next) => next !== choice && choose.mutate(next)}
            trigger={
              <Button variant="outline" size="sm" isLoading={choose.isPending}>
                Change
              </Button>
            }
          />
        </span>
      ) : null}
    </div>
  );
}
