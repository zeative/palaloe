import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { api, getParams } from "@/utils/api";

export type IgProfile = {
  username: string;
  fullName: string;
  biography: string;
  avatar: string;
  isVerified: boolean;
  isPrivate: boolean;
  followerCount: number;
  followingCount: number;
  postCount: number;
};

export type IgPost = {
  postId: string;
  shortcode: string;
  url: string;
  type: string;
  caption: string;
  image: string;
  takenAtIso: string;
  likeCount: number;
  commentCount: number;
  isVideo: boolean;
  isCarousel: boolean;
};

// Public profile data, for the rule preview.
export const useGetIgProfile = (username?: string) =>
  useQuery({
    enabled: !!username,
    staleTime: 10 * 60 * 1000,
    // Switching contacts changes the query key, so without this the panel would blank out
    // and re-skeleton on every click instead of holding the last photo while the new one loads.
    // Consumers must still gate on `data.username === theRequestedUsername` before rendering it —
    // this only stops the flicker, it does not guarantee the held-over data belongs to the new key.
    placeholderData: keepPreviousData,
    queryKey: ["ig-profile", username],
    queryFn: async (): Promise<IgProfile | null> => {
      const { data } = await api.get(
        `/crm/channels/instagram/profile?username=${encodeURIComponent(username || "")}`,
      );
      return data?.content ?? data?.data ?? null;
    },
  });

export const useGetIgPosts = (username?: string, page = 1, enabled = true) =>
  useQuery({
    enabled: !!username && enabled,
    staleTime: 10 * 60 * 1000,
    // Keep the previous page's data on screen while the next page loads.
    placeholderData: keepPreviousData,
    queryKey: ["ig-posts", username, page],
    queryFn: async (): Promise<{ posts: IgPost[]; hasMore: boolean }> => {
      const { data } = await api.get(
        `/crm/channels/instagram/posts?username=${encodeURIComponent(username || "")}&page=${page}`,
      );
      const payload = data?.content ?? data?.data ?? {};
      return { posts: payload.posts ?? [], hasMore: !!payload.hasMore };
    },
  });

export const useGetRules = (params?: Record<string, string>) =>
  useQuery({
    queryKey: ["automation-rules", params],
    queryFn: async () => {
      const { data } = await api.get(
        `/crm/automation-rules?${getParams(params || {})}`,
      );
      return data;
    },
  });

export const useGetAutomationLogs = (ruleId?: string) =>
  useQuery({
    queryKey: ["automation-logs", ruleId ?? "all"],
    queryFn: async () => {
      const { data } = await api.get(
        `/crm/automation-rules/logs${ruleId ? `?ruleId=${ruleId}` : ""}`,
      );
      return data;
    },
  });

export const useCreateRule = () =>
  useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { data } = await api.post("/crm/automation-rules", payload);
      return data;
    },
  });

export const useUpdateRule = () =>
  useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: { id: string } & Record<string, unknown>) => {
      const { data } = await api.put(`/crm/automation-rules/${id}`, payload);
      return data;
    },
  });

export const useDeleteRule = () =>
  useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.delete(`/crm/automation-rules/${id}`);
      return data;
    },
  });
