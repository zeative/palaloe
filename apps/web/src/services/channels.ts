import {
  type TCrmChannel,
  type TCrmChannelTakesRequest,
  type TPage,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";
import { CHANNEL_PLATFORM } from "@/constants/platforms";
import { CHANNELS, type TChannel } from "@/stores/channel";
import { type TAccountTag, accountTags } from "@/utils/account-tags";
import { type TApiError, request } from "@/utils/api";

/**
 * Every account someone added, whatever its channel. `live` keeps asking, for
 * a page that waits for one; `initial` is what the server knew already.
 */
export const useChannels = ({
  live = false,
  initial,
}: { live?: boolean; initial?: TCrmChannel[] } = {}) =>
  useQuery({
    queryKey: ["channels", "all"],
    queryFn: async () =>
      (await request<TPage<TCrmChannel>>("get", apiUrl.crm.channels)).entries,
    initialData: initial,
    refetchInterval: live ? 5_000 : false,
  });

/**
 * Whether an account is offered where one is chosen: nothing goes through one that is
 * not connected. One that was chosen before stays, to be seen and taken out.
 */
export const isOffered = (
  { sample, canSend }: Pick<TCrmChannel, "sample" | "canSend">,
  isChosen = false,
) => !sample && (canSend || isChosen);

/**
 * WhatsApp and Instagram, for what can be kept to one of them. Empty until
 * both are added: with one there is nothing to choose.
 */
export function useMetaChoice(): ("WHATSAPP" | "INSTAGRAM")[] {
  const added = useAddedChannels();
  return added.includes("whatsapp") && added.includes("instagram")
    ? ["WHATSAPP", "INSTAGRAM"]
    : [];
}

/** What contacts can be narrowed to. Empty with one: there is nothing to choose. */
export function useContactChoice(): (
  | "WHATSAPP"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "THREADS"
  | "TIKTOK"
  | "DISCORD"
  | "EMAIL"
)[] {
  const added = useAddedChannels();
  const choice = (
    [
      "WHATSAPP",
      "INSTAGRAM",
      "FACEBOOK",
      "THREADS",
      "TIKTOK",
      "DISCORD",
      "EMAIL",
    ] as const
  ).filter((platform) =>
    added.some((channel) => CHANNEL_PLATFORM[channel] === platform),
  );
  return choice.length > 1 ? choice : [];
}

/**
 * The channels with an account, in the order of the rail. The others are not
 * shown anywhere but in "Add a channel". The sample shop's do not count: its
 * chats are in the inbox, and nobody added them.
 */
export function useAddedChannels(): TChannel[] {
  const { data } = useChannels();
  return useMemo(
    () =>
      CHANNELS.filter((channel) =>
        data?.some(
          ({ type, sample }) => !sample && type === CHANNEL_PLATFORM[channel],
        ),
      ),
    [data],
  );
}

/** What comes in besides messages people wrote to an account. */
export function useSetTakes() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...takes }: { id: string } & TCrmChannelTakesRequest) =>
      request<null>("put", apiUrl.crm.channelTakes(id), takes),
    onError: (error) => toast.error((error as unknown as TApiError).message),
    onSettled: () => client.invalidateQueries({ queryKey: ["channels"] }),
  });
}

/** How an account is told from its neighbours; undefined where it has none. */
export function useAccountTag(
  id: string | undefined,
): (TAccountTag & { name: string; isOff: boolean }) | undefined {
  const { data } = useChannels();
  // One list for every row that asks, worked out once for each answer.
  const tag = data && id ? tagsOf(data).get(id) : undefined;
  const account = data?.find((one) => one.id === id);
  return tag && account
    ? { ...tag, name: account.name, isOff: !account.canSend }
    : undefined;
}

const worked = new WeakMap<TCrmChannel[], Map<string, TAccountTag>>();
function tagsOf(accounts: TCrmChannel[]) {
  let tags = worked.get(accounts);
  if (!tags) worked.set(accounts, (tags = accountTags(accounts)));
  return tags;
}
