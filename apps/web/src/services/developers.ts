import {
  type TApiKeyRequest,
  type TApiKeys,
  type TDelivery,
  type TNewApiKey,
  type TSigningKey,
  type TWebhook,
  type TWebhookRequest,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { type TApiError, request } from "@/utils/api";

const { developers } = apiUrl;
const KEYS = ["api-keys"] as const;
const HOOKS = ["webhooks"] as const;
const onError = (error: unknown) => toast.error((error as TApiError).message);

export const useApiKeys = () =>
  useQuery({
    queryKey: KEYS,
    queryFn: () => request<TApiKeys>("get", developers.keys),
  });

export function useApiKeyActions() {
  const client = useQueryClient();
  const settle = () => void client.invalidateQueries({ queryKey: KEYS });
  return {
    add: useMutation<TNewApiKey, TApiError, TApiKeyRequest>({
      mutationFn: (data) => request("post", developers.keys, data),
      onSuccess: settle,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        request<null>("delete", developers.keyById(id)),
      onSuccess: settle,
      onError,
    }),
  };
}

export const useWebhooks = () =>
  useQuery({
    queryKey: HOOKS,
    queryFn: () => request<TWebhook[]>("get", developers.webhooks),
  });

export function useWebhookActions() {
  const client = useQueryClient();
  const settle = () => void client.invalidateQueries({ queryKey: HOOKS });
  return {
    save: useMutation<
      TWebhook,
      TApiError,
      { id?: string; webhook: TWebhookRequest }
    >({
      mutationFn: ({ id, webhook }) =>
        id
          ? request("put", developers.webhookById(id), webhook)
          : request("post", developers.webhooks, webhook),
      // Its own page opens next, and is not to say that it is gone.
      onSuccess: (saved) => {
        client.setQueryData<TWebhook[]>(HOOKS, (all) =>
          !all
            ? all
            : all.some(({ id }) => id === saved.id)
              ? all.map((one) => (one.id === saved.id ? saved : one))
              : [...all, saved],
        );
        settle();
      },
    }),
    turn: useMutation({
      mutationFn: ({ id, isOn }: { id: string; isOn: boolean }) =>
        request<null>("patch", developers.webhookById(id), { isOn }),
      onMutate: ({ id, isOn }) =>
        client.setQueryData<TWebhook[]>(HOOKS, (all) =>
          all?.map((one) => (one.id === id ? { ...one, isOn } : one)),
        ),
      onError,
      onSettled: settle,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        request<null>("delete", developers.webhookById(id)),
      onSuccess: settle,
      onError,
    }),
  };
}

const deliveriesOf = (id: string) => ["deliveries", id] as const;
/** While someone looks, what happens shows by itself. */
export const useDeliveries = (id: string) =>
  useQuery({
    queryKey: deliveriesOf(id),
    queryFn: () => request<TDelivery[]>("get", developers.deliveries(id)),
    refetchInterval: 5_000,
  });

export function useDeliveryActions(webhookId: string) {
  const client = useQueryClient();
  const onSettled = () => {
    void client.invalidateQueries({ queryKey: deliveriesOf(webhookId) });
    void client.invalidateQueries({ queryKey: HOOKS });
  };
  return {
    test: useMutation<TDelivery, TApiError, void>({
      mutationFn: () => request("post", developers.webhookTest(webhookId)),
      onError,
      onSettled,
    }),
    again: useMutation<TDelivery, TApiError, string>({
      mutationFn: (id) => request("post", developers.deliveryById(id)),
      onError,
      onSettled,
    }),
  };
}

// Never kept: it is asked for when someone wants to see it.
export const useSigningKey = () =>
  useMutation<TSigningKey, TApiError, void>({
    mutationFn: () => request("get", developers.signing),
    onError,
  });
export const useChangeSigningKey = () =>
  useMutation<TSigningKey, TApiError, void>({
    mutationFn: () => request("post", developers.signing),
    onError,
  });
