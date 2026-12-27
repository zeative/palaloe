import {
  type TCommentRule,
  type TCommentRuleRequest,
  type TInstagramPost,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { type TApiError, request } from "@/utils/api";

const { crm } = apiUrl;
const KEY = ["comment-rules"];

/** Instagram: what whoever comments is sent. */
export const useCommentRules = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TCommentRule[]>("get", crm.commentRules),
  });

/** An account's latest posts, to pick one from. */
export const useInstagramPosts = (channelId: string | undefined) =>
  useQuery({
    queryKey: ["instagram-posts", channelId],
    queryFn: () =>
      request<TInstagramPost[]>("get", crm.channelPosts(channelId ?? "")),
    enabled: !!channelId,
    staleTime: 5 * 60_000,
    retry: false,
  });

export function useCommentRuleActions() {
  const client = useQueryClient();
  const settle = () => client.invalidateQueries({ queryKey: KEY });
  const onError = (error: unknown) => toast.error((error as TApiError).message);
  return {
    save: useMutation<
      TCommentRule,
      TApiError,
      { id?: string; rule: TCommentRuleRequest }
    >({
      mutationFn: ({ id, rule }) =>
        id
          ? request("put", crm.commentRuleById(id), rule)
          : request("post", crm.commentRules, rule),
      onSuccess: settle,
    }),
    turn: useMutation({
      mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
        request<null>("patch", crm.commentRuleById(id), { isActive }),
      onMutate: ({ id, isActive }) => {
        client.setQueryData<TCommentRule[]>(KEY, (rules) =>
          rules?.map((rule) => (rule.id === id ? { ...rule, isActive } : rule)),
        );
      },
      onError,
      onSettled: settle,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        request<null>("delete", crm.commentRuleById(id)),
      onSuccess: settle,
      onError,
    }),
  };
}
