import {
  type TAddDealRequest,
  type TChangeDealRequest,
  type TDeal,
  type TDealBoard,
  type TDealPage,
  type TDealQuery,
  type TDealSettings,
  type TDealStage,
  type TDealStageRequest,
  apiUrl,
} from "@palaloe/contracts";
import {
  type QueryClient,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMay } from "@/stores/auth";
import { request } from "@/utils/api";
import { onError, recordKeys, refresh } from "./records";

const { crm } = apiUrl;
const queryOf = (query: Record<string, string | undefined>) =>
  new URLSearchParams(
    Object.entries(query).filter((one): one is [string, string] => !!one[1]),
  );

type TBoardQuery = { search?: string; who?: string };
export const useDealBoard = (query: TBoardQuery, enabled = true) =>
  useQuery({
    queryKey: [...recordKeys.board, query],
    queryFn: () =>
      request<TDealBoard>("get", `${crm.dealBoard}?${queryOf(query)}`),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useDeals = (query: TDealQuery, enabled = true) => {
  const may = useMay();
  return useInfiniteQuery({
    queryKey: [...recordKeys.deals, "list", query],
    queryFn: ({ pageParam }) =>
      request<TDealPage>(
        "get",
        `${crm.deals}?${queryOf({ ...query, before: pageParam })}`,
      ),
    initialPageParam: "",
    getNextPageParam: (last) => last.next ?? undefined,
    placeholderData: keepPreviousData,
    enabled: enabled && may("deals"),
  });
};

export const useDeal = (id: string) =>
  useQuery({
    queryKey: recordKeys.deal(id),
    queryFn: () => request<TDeal>("get", crm.dealById(id)),
    retry: false,
  });

const NONE: TDealStage[] = [];
export const useDealStages = (): TDealStage[] =>
  useQuery({
    queryKey: recordKeys.dealStages,
    queryFn: () => request<TDealStage[]>("get", crm.dealStages),
    staleTime: 60_000,
  }).data ?? NONE;
export const useDealStage = (id: string | null | undefined) =>
  useDealStages().find((stage) => stage.id === id);

const CURRENCY = ["deal-settings"];
/** What every amount is in. */
export const useCurrency = (): string =>
  useQuery({
    queryKey: CURRENCY,
    queryFn: () => request<TDealSettings>("get", crm.dealSettings),
    staleTime: 5 * 60_000,
  }).data?.currency ?? "IDR";

/** Takes it out of its column and puts it on top of the other one. */
function move(client: QueryClient, id: string, changes: TChangeDealRequest) {
  client.setQueriesData<TDealBoard>({ queryKey: recordKeys.board }, (board) => {
    const deal = board?.columns
      .flatMap(({ deals }) => deals)
      .find((one) => one.id === id);
    if (!board || !deal) return board;
    const isOver = changes.status === "won" || changes.status === "lost";
    const amount = deal.amount ?? 0;
    return {
      ...board,
      columns: board.columns.map((column) => {
        const isFrom = column.id === deal.stageId;
        const isTo = !isOver && column.id === (changes.stageId ?? deal.stageId);
        if (!isFrom && !isTo) return column;
        const by = (isTo ? 1 : 0) - (isFrom ? 1 : 0);
        return {
          ...column,
          count: column.count + by,
          amount: column.amount + by * amount,
          deals: [
            ...(isTo && !isFrom
              ? [
                  {
                    ...deal,
                    ...changes,
                    stageAt: new Date().toISOString(),
                  } as TDeal,
                ]
              : []),
            ...column.deals.filter((one) => isTo || one.id !== id),
          ],
        };
      }),
    };
  });
}

export function useDealActions() {
  const client = useQueryClient();
  const settled = (deal: TDeal | null | undefined) =>
    refresh(client, {
      contactId: deal?.contact?.id,
      companyId: deal?.company?.id,
      dealId: deal?.id,
    });
  return {
    add: useMutation({
      mutationFn: (deal: TAddDealRequest) =>
        request<TDeal>("post", crm.deals, deal),
      onSettled: settled,
    }),
    change: useMutation({
      mutationFn: ({ id, ...changes }: { id: string } & TChangeDealRequest) =>
        request<TDeal>("put", crm.dealById(id), changes),
      onMutate: async ({ id, fields, ...changes }) => {
        await client.cancelQueries({ queryKey: recordKeys.board });
        if (changes.stageId || changes.status) move(client, id, changes);
        client.setQueryData<TDeal>(recordKeys.deal(id), (now) =>
          now
            ? ({
                ...now,
                ...changes,
                fields: { ...now.fields, ...fields },
              } as TDeal)
            : now,
        );
      },
      onSuccess: (deal) => client.setQueryData(recordKeys.deal(deal.id), deal),
      onError,
      onSettled: settled,
    }),
    remove: useMutation({
      mutationFn: ({ id }: TDeal) => request<null>("delete", crm.dealById(id)),
      onError,
      onSettled: (_data, _error, deal) => settled(deal),
    }),
  };
}

export function useDealStageActions() {
  const client = useQueryClient();
  const all = {
    onError,
    onSettled: () => {
      for (const queryKey of [
        recordKeys.dealStages,
        recordKeys.deals,
        ["automations"],
      ])
        void client.invalidateQueries({ queryKey });
    },
  };
  return {
    add: useMutation({
      mutationFn: (stage: TDealStageRequest) =>
        request<{ id: string }>("post", crm.dealStages, stage),
      ...all,
    }),
    save: useMutation({
      mutationFn: ({ id, ...stage }: { id: string } & TDealStageRequest) =>
        request<null>("put", crm.dealStageById(id), stage),
      ...all,
    }),
    order: useMutation({
      mutationFn: (ids: string[]) =>
        request<null>("put", crm.dealStageOrder, { ids }),
      onMutate: (ids) => {
        client.setQueryData<TDealStage[]>(recordKeys.dealStages, (now) =>
          now?.toSorted((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)),
        );
      },
      ...all,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        request<null>("delete", crm.dealStageById(id)),
      ...all,
    }),
    setCurrency: useMutation({
      mutationFn: (currency: string) =>
        request<TDealSettings>("put", crm.dealSettings, { currency }),
      onSuccess: (settings) => client.setQueryData(CURRENCY, settings),
      onError,
      onSettled: () => client.invalidateQueries({ queryKey: recordKeys.deals }),
    }),
  };
}
