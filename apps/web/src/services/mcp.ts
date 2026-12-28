import {
  type TMcpAnswer,
  type TMcpApps,
  type TMcpWayBack,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { type TApiError, request } from "@/utils/api";

const { mcp } = apiUrl;
const APPS = ["mcp-apps"] as const;

/** AI apps that were let in. One may come in while this is open in another tab. */
export const useMcpApps = () =>
  useQuery({
    queryKey: APPS,
    queryFn: () => request<TMcpApps>("get", mcp.apps),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

export function useDisconnectApp() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<null>("delete", mcp.appById(id)),
    onSuccess: () => client.invalidateQueries({ queryKey: APPS }),
    onError: (error) => toast.error((error as unknown as TApiError).message),
  });
}

/** What whoever is asked says to an app that wants in; then it is back to the app. */
export const useAnswerApp = () =>
  useMutation<TMcpWayBack, TApiError, TMcpAnswer>({
    mutationFn: (answer) => request("post", mcp.answer, answer),
    onSuccess: ({ redirect }) => window.location.assign(redirect),
  });
