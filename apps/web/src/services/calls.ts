"use client";

import {
  type TCall,
  type TCallReadiness,
  type TCallRecord,
  type TCrmMessage,
  type TPage,
  type TStartCallRequest,
  apiUrl,
} from "@palaloe/contracts";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { playSound } from "@/components/notifications/audio";
import { t } from "@/i18n";
import { hangUp, openMicrophone, speak, useOnCall } from "@/utils/call-audio";
import { type TApiError, getParams, request } from "@/utils/api";

const { crm } = apiUrl;
const NOW = ["calls", "now"];

/** The calls going on, wherever in the app someone is. */
export const useCallsNow = () =>
  useQuery({
    queryKey: NOW,
    queryFn: () => request<TCall[]>("get", crm.callsNow),
  });

/** What the live socket says about one. */
export function applyCall(client: QueryClient, call: TCall) {
  // Only the one they are on: a colleague's or the AI's makes no sound here.
  if (useOnCall.getState().id === call.id) {
    const before = client
      .getQueryData<TCall[]>(NOW)
      ?.find(({ id }) => id === call.id)?.state;
    if (call.state === "ended") playSound("ended");
    else if (call.state === "active" && before && before !== "active")
      playSound("connected");
  }
  client.setQueryData<TCall[]>(NOW, (calls = []) => {
    const others = calls.filter(({ id }) => id !== call.id);
    return call.state === "ended" ? others : [...others, call];
  });
  if (call.state === "ended") {
    if (useOnCall.getState().id === call.id) hangUp();
    void client.invalidateQueries({ queryKey: ["calls", "before"] });
  }
}

export type TPastCall = TCrmMessage & {
  native: TCallRecord;
  conversation: {
    id: string;
    platform: TCall["platform"];
    channelId: string;
    contact: TCall["contact"];
  };
};
export const usePastCalls = (page: number, rows: number) =>
  useQuery({
    queryKey: ["calls", "before", page, rows],
    queryFn: () =>
      request<TPage<TPastCall>>(
        "get",
        `${crm.calls}?${getParams({ page, rows })}`,
      ),
    placeholderData: (before) => before,
  });

/** Whether they can be called. Asked when someone reaches for the button. */
export const useCallReadiness = (chatId: string, enabled: boolean) =>
  useQuery({
    queryKey: ["calls", "may", chatId],
    queryFn: () => request<TCallReadiness>("get", crm.conversationCall(chatId)),
    enabled,
    staleTime: 10_000,
  });

export function useCallActions() {
  const client = useQueryClient();
  const onError = (error: unknown) =>
    toast.error((error as TApiError | Error).message);
  /** The microphone first: nobody is rung, or picked up, to hear nothing. */
  const withMicrophone = async (run: () => Promise<TCall>) => {
    await openMicrophone();
    try {
      const call = await run();
      applyCall(client, call);
      if (call.state !== "ended") await speak(call.id);
      return call;
    } catch (error) {
      hangUp();
      throw error;
    }
  };
  return {
    start: useMutation({
      mutationFn: ({
        chatId,
        ...how
      }: { chatId: string } & TStartCallRequest) => {
        const place = () =>
          request<TCall>("post", crm.conversationCall(chatId), how);
        return how.by === "me" ? withMicrophone(place) : place();
      },
      onSuccess: (call) => applyCall(client, call),
      onError,
    }),
    answer: useMutation({
      mutationFn: (id: string) =>
        withMicrophone(() => request<TCall>("post", crm.callAnswer(id))),
      onError,
    }),
    /** From the AI, from a colleague, or back after a reload. */
    take: useMutation({
      mutationFn: (id: string) =>
        withMicrophone(() => request<TCall>("post", crm.callTake(id))),
      onError,
    }),
    end: useMutation({
      mutationFn: (id: string) => request<null>("post", crm.callEnd(id)),
      onMutate: (id) => {
        if (useOnCall.getState().id === id) hangUp();
      },
      // Over already: that is what was wanted.
      onSettled: () => client.invalidateQueries({ queryKey: NOW }),
    }),
    ask: useMutation({
      mutationFn: (chatId: string) =>
        request<null>("post", crm.conversationMayCall(chatId)),
      onSuccess: (_, chatId) => {
        toast.success(t("They were asked"));
        void client.invalidateQueries({ queryKey: ["calls", "may", chatId] });
      },
      onError,
    }),
  };
}
