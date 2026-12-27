import {
  type TCrmUpdateContactRequest,
  type TLabels,
  type TStage,
  type TStageRequest,
  type TTag,
  type TTagRequest,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { inboxKeys, patchContact } from "@/services/inbox/cache";
import { type TApiError, request } from "@/utils/api";

const { crm } = apiUrl;
const KEY = ["labels"];
const NONE: TLabels = { stages: [], tags: [] };

/** The stages and tags contacts are sorted by. */
export const useLabels = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TLabels>("get", crm.labels),
    staleTime: 60_000,
  });

export const useStages = (): TStage[] => (useLabels().data ?? NONE).stages;
export const useStage = (id: string | null | undefined) =>
  useStages().find((stage) => stage.id === id);
export const useTags = (): TTag[] => (useLabels().data ?? NONE).tags;

const onError = (error: unknown) => toast.error((error as TApiError).message);

export function useLabelActions() {
  const client = useQueryClient();
  // Names and colours are on contacts, chats and automations as well.
  const onSettled = () => {
    for (const queryKey of [KEY, ["contacts"], ["automations"], inboxKeys.all])
      void client.invalidateQueries({ queryKey });
  };
  const all = { onError, onSettled };
  return {
    addStage: useMutation({
      mutationFn: (stage: TStageRequest) =>
        request<{ id: string }>("post", crm.stages, stage),
      ...all,
    }),
    saveStage: useMutation({
      mutationFn: ({ id, ...stage }: { id: string } & TStageRequest) =>
        request<null>("put", crm.stageById(id), stage),
      ...all,
    }),
    orderStages: useMutation({
      mutationFn: (ids: string[]) =>
        request<null>("put", crm.stageOrder, { ids }),
      onMutate: (ids) => {
        client.setQueryData<TLabels>(KEY, (now) =>
          now
            ? {
                ...now,
                stages: now.stages.toSorted(
                  (a, b) => ids.indexOf(a.id) - ids.indexOf(b.id),
                ),
              }
            : now,
        );
      },
      ...all,
    }),
    removeStage: useMutation({
      mutationFn: (id: string) => request<null>("delete", crm.stageById(id)),
      ...all,
    }),
    addTag: useMutation({
      mutationFn: (tag: TTagRequest) => request<null>("post", crm.tags, tag),
      ...all,
    }),
    saveTag: useMutation({
      mutationFn: ({ before, ...tag }: { before: string } & TTagRequest) =>
        request<null>("put", crm.tagByName(before), tag),
      ...all,
    }),
    removeTag: useMutation({
      mutationFn: (name: string) =>
        request<null>("delete", crm.tagByName(name)),
      ...all,
    }),
  };
}

/** Moves a contact to a stage or changes its tags, from wherever it is on screen. */
export function useSortContact() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...changes
    }: { id: string } & Pick<TCrmUpdateContactRequest, "stageId" | "tags">) =>
      request("put", crm.contactById(id), changes),
    onMutate: ({ id, ...changes }) => patchContact(client, id, changes),
    onError: (error) => {
      onError(error);
      void client.invalidateQueries({ queryKey: inboxKeys.all });
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["contacts"] });
      void client.invalidateQueries({ queryKey: KEY });
    },
  });
}
