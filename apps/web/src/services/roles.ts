import {
  type TAddRoleRequest,
  type TTeamRoleInUse,
  type TUpdateRoleRequest,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TEAM_KEY } from "@/services/account";
import { type TApiError, request } from "@/utils/api";

const KEY = ["roles"] as const;
const { team } = apiUrl;

/** The roles there are, the owner's first. */
export const useRoles = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TTeamRoleInUse[]>("get", team.roles),
  });

export function useRoleActions() {
  const client = useQueryClient();
  const onSuccess = () => {
    void client.invalidateQueries({ queryKey: TEAM_KEY });
    return client.invalidateQueries({ queryKey: KEY });
  };
  return {
    add: useMutation<TTeamRoleInUse, TApiError, TAddRoleRequest>({
      mutationFn: (data) => request("post", team.roles, data),
      onSuccess,
    }),
    update: useMutation<
      TTeamRoleInUse,
      TApiError,
      TUpdateRoleRequest & { id: string }
    >({
      mutationFn: ({ id, ...data }) =>
        request("patch", team.roleById(id), data),
      onSuccess,
    }),
    remove: useMutation<null, TApiError, string>({
      mutationFn: (id) => request("delete", team.roleById(id)),
      onSuccess,
    }),
  };
}
