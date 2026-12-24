import type { TCrmCreateBroadcastRequest } from "@palaloe/contracts";
import { keepPreviousData, useQuery, useMutation } from "@tanstack/react-query";
import { api } from "@/utils/api";

const LIVE_STATUSES = ["QUEUED", "RUNNING"];

// getParams() only forwards pagination fields, so filters like status/limit need their own query string.
function toQuery(params?: Record<string, unknown>) {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params ?? {})) {
    if (val !== undefined && val !== null && val !== "")
      qs.set(key, String(val));
  }
  return qs.toString();
}

function unwrap<T>(data: { content?: T } | T | undefined): T | undefined {
  return data && typeof data === "object" && "content" in data
    ? (data as { content?: T }).content
    : (data as T);
}

export const useGetBroadcasts = (params?: Record<string, unknown>) => {
  return useQuery({
    queryKey: ["broadcasts", params],
    queryFn: async () => {
      const { data } = await api.get(`/crm/broadcasts?${toQuery(params)}`);
      return data;
    },
    // Poll only while something is actually sending; stops once every campaign settles.
    refetchInterval: (query) => {
      const list = unwrap<{ status: string }[]>(query.state.data);
      return Array.isArray(list) &&
        list.some((b) => LIVE_STATUSES.includes(b.status))
        ? 15000
        : false;
    },
  });
};

export const useGetBroadcastById = (id: string) => {
  return useQuery({
    queryKey: ["broadcasts", id],
    queryFn: async () => {
      const { data } = await api.get(`/crm/broadcasts/${id}`);
      return data;
    },
    enabled: !!id,
    refetchInterval: (query) => {
      const broadcast = unwrap<{ status: string }>(query.state.data);
      return broadcast && LIVE_STATUSES.includes(broadcast.status)
        ? 10000
        : false;
    },
  });
};

export const useGetBroadcastRecipients = (
  broadcastId: string,
  params?: Record<string, unknown>,
  options?: { live?: boolean },
) => {
  return useQuery({
    queryKey: ["broadcast-recipients", broadcastId, params],
    queryFn: async () => {
      const { data } = await api.get(
        `/crm/broadcasts/${broadcastId}/recipients?${toQuery(params)}`,
      );
      return data;
    },
    enabled: !!broadcastId,
    placeholderData: keepPreviousData,
    refetchInterval: options?.live ? 10000 : false,
  });
};

export const usePreviewContacts = (params?: Record<string, unknown>) => {
  return useQuery({
    queryKey: ["broadcast-preview", params],
    queryFn: async () => {
      const { data } = await api.get(
        `/crm/broadcasts/preview?${toQuery(params)}`,
      );
      return data;
    },
    enabled: !!params?.channelId,
    placeholderData: keepPreviousData,
  });
};

export const usePreviewImportedContacts = () => {
  return useMutation({
    mutationFn: async (contacts: { phone: string; name?: string }[]) => {
      const { data } = await api.post("/crm/broadcasts/preview-import", {
        contacts,
      });
      return data;
    },
  });
};

export const useCreateBroadcast = () => {
  return useMutation({
    mutationFn: async (payload: TCrmCreateBroadcastRequest) => {
      const { data } = await api.post("/crm/broadcasts", payload);
      return data;
    },
  });
};

export const useStartBroadcast = () => {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post(`/crm/broadcasts/${id}/start`);
      return data;
    },
  });
};

export const usePauseBroadcast = () => {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post(`/crm/broadcasts/${id}/pause`);
      return data;
    },
  });
};

export const useCancelBroadcast = () => {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post(`/crm/broadcasts/${id}/cancel`);
      return data;
    },
  });
};
