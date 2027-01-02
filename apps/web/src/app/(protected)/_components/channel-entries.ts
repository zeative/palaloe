import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { CHANNEL_PLATFORM, logoOf } from "@/constants/platforms";
import { useAddedChannels, useChannels } from "@/services/channels";
import { useChannel } from "@/stores/channel";
import { accountAddress, besideLogo } from "@/utils/account-tags";
import { CHANNEL_AREAS, type TNavArea, findNav } from "../_constants/nav";

/** A channel, or one account of a channel that has several. */
export type TChannelEntry = {
  key: string;
  area: TNavArea;
  href: string;
  /** WhatsApp has two: a number of Meta's, and one linked by its QR code. */
  logo: string;
  /** To read beside its logo. */
  title: string;
  /** Its number or handle, where the title is another name. */
  address?: string;
  /** Left out where the channel is one account. */
  accountId?: string;
  /** Nothing goes in or out of it now. */
  isOff: boolean;
  active: boolean;
  /** Of several, the one its logo opens: here, or the one that was open last. */
  isLast: boolean;
};

/** One logo on the rail, and the accounts behind it. */
export type TPlatformEntries = { area: TNavArea; entries: TChannelEntry[] };

export function byPlatform(entries: TChannelEntry[]): TPlatformEntries[] {
  const platforms = new Map<string, TPlatformEntries>();
  for (const entry of entries) {
    const known = platforms.get(entry.area.id);
    if (known) known.entries.push(entry);
    else platforms.set(entry.area.id, { area: entry.area, entries: [entry] });
  }
  return [...platforms.values()];
}

/**
 * What stands for the channels in the navigation: every account, so two numbers
 * are two of them, told apart by their tags. The rail puts those of a platform
 * behind one logo (`byPlatform`); a phone's menu has room for each.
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
                logo: area.icon,
                title: area.title,
                address: accounts[0] && accountAddress(accounts[0]),
                isOff: accounts.length === 1 && !accounts[0].canSend,
                active: isHere,
                isLast: true,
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
              logo: logoOf(account),
              title,
              address: title.includes(address) ? undefined : address,
              accountId: id,
              isOff: !canSend,
              active: isHere && id === open,
              isLast: id === open,
            };
          });
        }),
    [added, channels, here, asked, last],
  );
}
