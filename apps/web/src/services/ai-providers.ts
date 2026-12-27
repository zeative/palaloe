import {
  type TAiModelTest,
  type TAiProvider,
  type TAiProviders,
  type TChooseEmbeddingsRequest,
  type TConnectAiProviderRequest,
  apiUrl,
  parseModelRef,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "@/utils/api";

const KEY = ["ai-providers"] as const;

/** Who runs the AI's models here, and the models each of them offers. */
export const useAiProviders = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TAiProviders>("get", crm.aiProviders),
  });
const { crm } = apiUrl;

export function useProviderActions() {
  const client = useQueryClient();
  const settled = {
    onSuccess: (data: TAiProviders) => {
      client.setQueryData(KEY, data);
      // Whether the AI is on, what agents run on, how the knowledge is read.
      for (const key of [
        "onboarding",
        "ai-global-config",
        "ai-agent-configs",
        "ai-agent-config",
        "knowledgebase",
      ])
        void client.invalidateQueries({ queryKey: [key] });
    },
  };
  const connect = useMutation({
    mutationFn: ({
      id,
      ...data
    }: { id: TAiProvider } & TConnectAiProviderRequest) =>
      request<TAiProviders>("put", crm.aiProviderById(id), data),
    ...settled,
  });
  const disconnect = useMutation({
    mutationFn: (id: TAiProvider) =>
      request<TAiProviders>("delete", crm.aiProviderById(id)),
    ...settled,
  });
  const chooseEmbeddings = useMutation({
    mutationFn: (model: string) =>
      request<TAiProviders>("put", crm.aiEmbeddings, {
        model,
      } satisfies TChooseEmbeddingsRequest),
    ...settled,
  });
  const test = useMutation({
    mutationFn: (model: string) =>
      request<TAiModelTest>("post", crm.aiProviderTest, { model }),
  });
  return { connect, disconnect, chooseEmbeddings, test };
}

/** A model as people call it: the provider's own name for it when known. */
export function modelName(ref: string, providers?: TAiProviders): string {
  const parsed = parseModelRef(ref);
  if (!parsed) return ref;
  const connection = providers?.connections.find(
    ({ id }) => id === parsed.provider,
  );
  return (
    [...(connection?.models ?? []), ...(connection?.embeddings ?? [])].find(
      ({ id }) => id === parsed.model,
    )?.name ?? parsed.model
  );
}
