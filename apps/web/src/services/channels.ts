import { type TCrmChannel, type TPage, apiUrl } from "@palaloe/contracts";
import { useQuery } from "@tanstack/react-query";
import { request } from "@/utils/api";

/** Every connected account, whatever its channel. */
export const useChannels = () =>
  useQuery({
    queryKey: ["channels", "all"],
    queryFn: async () =>
      (await request<TPage<TCrmChannel>>("get", apiUrl.crm.channels)).entries,
  });
