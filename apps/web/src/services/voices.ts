import {
  type TAiProviders,
  type TCallTrial,
  type TChangeCallSettingsRequest,
  type TChooseVoiceRequest,
  type TVoiceList,
  type TVoiceModels,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { t } from "@/i18n";
import { AI_PROVIDERS_KEY } from "@/services/ai-providers";
import { patchMessage } from "@/services/inbox/cache";
import { type TApiError, request, requestFile } from "@/utils/api";

const { crm } = apiUrl;

/** Every voice of every provider that is connected, asked once it is looked for. */
export const useVoices = (enabled: boolean) =>
  useQuery({
    queryKey: ["voices"],
    queryFn: () => request<TVoiceList[]>("get", crm.aiVoices),
    enabled,
    staleTime: 10 * 60_000,
  });

export function useChooseVoice() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (voice: string) =>
      request<TAiProviders>("put", crm.aiVoice, {
        voice,
      } satisfies TChooseVoiceRequest),
    onSuccess: (data) => client.setQueryData(AI_PROVIDERS_KEY, data),
    onError: (error) =>
      toast.error(t("Couldn't use this voice"), {
        description: (error as unknown as TApiError).message,
      }),
  });
}

/** The models to speak and to hear with, of everyone who is connected. */
export const useVoiceModels = () =>
  useQuery({
    queryKey: ["voices", "models"],
    queryFn: () => request<TVoiceModels>("get", crm.aiCallModels),
    staleTime: 10 * 60_000,
  });

/** How the AI is on the phone. A change is seen at once, and taken back if it fails. */
export function useChangeCalls() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: TChangeCallSettingsRequest) =>
      request<TAiProviders>("put", crm.aiCalls, change),
    onMutate: async (change) => {
      await client.cancelQueries({ queryKey: AI_PROVIDERS_KEY });
      const before = client.getQueryData<TAiProviders>(AI_PROVIDERS_KEY);
      if (before) {
        client.setQueryData<TAiProviders>(AI_PROVIDERS_KEY, {
          ...before,
          voice: {
            ...before.voice,
            calls: { ...before.voice.calls, ...change },
          },
        });
      }
      return before;
    },
    onSuccess: (data) => client.setQueryData(AI_PROVIDERS_KEY, data),
    onError: (error, _change, before) => {
      client.setQueryData(AI_PROVIDERS_KEY, before);
      toast.error(t("Couldn't save this"), {
        description: (error as unknown as TApiError).message,
      });
    },
    // One after the other: the last one pressed is the one that stays.
    scope: { id: "calls" },
  });
}

/** Asks it something out loud, and times the answer. */
export const useTimeCall = () =>
  useMutation<TCallTrial, TApiError>({
    mutationFn: () => request<TCallTrial>("post", crm.aiCallTry),
  });

/** One silent sample: a phone lets sound start only while it is being touched. */
const SILENCE =
  "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQIAAAAAAA==";

/** Says hello in a voice. One at a time; asking for the same one again stops it. */
export function useTryVoice() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [now, setNow] = useState<{ voice: string; isLoading: boolean } | null>(
    null,
  );
  const turn = useRef(0);

  const stop = () => {
    turn.current++;
    audio.current?.pause();
    setNow(null);
  };
  useEffect(
    () => () => {
      turn.current++;
      audio.current?.pause();
    },
    [],
  );

  const play = async (voice: string) => {
    const isSame = now?.voice === voice;
    stop();
    if (isSame) return;
    const mine = turn.current;
    const player = (audio.current ??= new Audio());
    player.src = SILENCE;
    void player.play().catch(() => undefined);
    setNow({ voice, isLoading: true });
    try {
      const file = await requestFile("post", crm.aiVoiceTry, { voice });
      if (turn.current !== mine) return;
      const url = URL.createObjectURL(file);
      player.onended = () => {
        URL.revokeObjectURL(url);
        if (turn.current === mine) setNow(null);
      };
      player.src = url;
      await player.play();
      setNow({ voice, isLoading: false });
    } catch (error) {
      if (turn.current !== mine) return;
      setNow(null);
      toast.error(t("Couldn't hear this voice"), {
        description: (error as TApiError).message,
      });
    }
  };
  return { now, play, stop };
}

/** Writes a voice message out; everyone who has the chat open gets to read it. */
export function useReadVoiceNote(chatId: string, messageId: string) {
  const client = useQueryClient();
  return useMutation<string, TApiError>({
    mutationFn: () => request<string>("post", crm.messageTranscript(messageId)),
    onSuccess: (transcript) =>
      patchMessage(client, chatId, messageId, { transcript }),
  });
}
