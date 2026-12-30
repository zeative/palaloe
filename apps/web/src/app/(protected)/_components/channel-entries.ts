import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { CHANNEL_PLATFORM } from "@/constants/platforms";
import { useAddedChannels, useChannels } from "@/services/channels";
import { useChannel } from "@/stores/channel";
import { accountAddress, besideLogo } from "@/utils/account-tags";
import { CHANNEL_AREAS, type TNavArea, findNav } from "../_constants/nav";

/** A channel, or one account of a channel that has several. */
export type TChannelEntry = {
  key: string;
  area: TNavArea;
  href: string;
  /** To read beside its logo. */
  title: string;
  /** Its number or handle, where the title is another name. */
  address?: string;
  /** Left out where the channel is one account. */
  accountId?: string;
  /** Nothing goes in or out of it now. */
  isOff: boolean;
  active: boolean;
};

/**
 * What stands for the channels in the navigation: a logo for each account, so
 * two numbers are two of them, told apart by their tags.
 */
export function useChannelEntries(): TChannelEntry[] {
  const pathname = usePathname();
  const asked = useSearchParams().get("account");
  const here = findNav(pathname)?.area.channel;
  const added = useAddedChannels();
  const { data: channels } = useChannels();
  const last = useChannel((s) => s.accounts);
  const setAccount = useChannel((s) => s.setAccount);

  // The other pages of a channel are of all its accounts: the one that was open
  // stays the one that is lit.
  useEffect(() => {
    if (here && asked) setAccount(here, asked);
  }, [here, asked, setAccount]);

  return useMemo(
    () =>
      CHANNEL_AREAS()
        .filter(({ channel }) => added.includes(channel!) || channel === here)
        .flatMap((area): TChannelEntry[] => {
          const channel = area.channel!;
          const isHere = channel === here;
          const accounts = (channels ?? []).filter(
            ({ type, sample }) => !sample && type === CHANNEL_PLATFORM[channel],
          );
          const base = area.items[0].url;
          if (accounts.length < 2)
            return [
              {
                key: area.id,
                area,
                href: base,
                title: area.title,
                address: accounts[0] && accountAddress(accounts[0]),
                isOff: accounts.length === 1 && !accounts[0].canSend,
                active: isHere,
              },
            ];
          const wanted = asked ?? last[channel];
          const open = accounts.some(({ id }) => id === wanted)
            ? wanted
            : accounts[0].id;
          return accounts.map((account) => {
            const { id, canSend } = account;
            const title = besideLogo(account.name);
            const address = accountAddress(account);
            return {
              key: id,
              area,
              href: `${base}?account=${id}`,
              title,
              address: title.includes(address) ? undefined : address,
              accountId: id,
              isOff: !canSend,
              active: isHere && id === open,
            };
          });
        }),
    [added, channels, here, asked, last],
  );
}
