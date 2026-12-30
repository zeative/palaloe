"use client";

import type { TConnection } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { toast } from "sonner";
import { create } from "zustand";
import {
  type MarketplacePlatform,
  useGetMarketplaceStatus,
  useStartMarketplaceAuthorize,
} from "@/app/(protected)/accounts/_api";
import {
  ConnectionSheet,
  type TOpenConnection,
} from "@/components/connections/connection-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import {
  CHANNEL_PLATFORM,
  CHANNEL_SERVICE,
  COMING_CHANNELS,
  PLATFORM_META,
  isMarketplacePlatform,
} from "@/constants/platforms";
import { t } from "@/i18n";
import { useAddedChannels } from "@/services/channels";
import { useMay } from "@/stores/auth";
import { CHANNELS } from "@/stores/channel";
import type { TApiError } from "@/utils/api";

/** Which one to add, then how. Anything on a page can open either. */
export const useAddChannel = create<{
  picking: boolean;
  setup: TOpenConnection | null;
  /** "Add a channel": which one? */
  pick: () => void;
  /** Straight to the steps and keys of one, a channel or anything else. */
  setUp: (service: TConnection, id?: string) => void;
  open: (setup: TOpenConnection) => void;
  close: () => void;
}>()((set) => ({
  picking: false,
  setup: null,
  pick: () => set({ picking: true, setup: null }),
  setUp: (service, id) => set({ picking: false, setup: { service, id } }),
  open: (setup) => set({ picking: false, setup }),
  close: () => set({ picking: false, setup: null }),
}));

/** Sends the seller to the marketplace to say yes; it sends them back to Accounts. */
export function useMarketplaceConnect() {
  const { mutateAsync, isPending, variables } = useStartMarketplaceAuthorize();
  const connect = async (platform: MarketplacePlatform) => {
    try {
      const { authorizationUrl } = await mutateAsync(platform);
      window.location.assign(authorizationUrl);
    } catch (error) {
      toast.error(
        t("Couldn't open {name}. {reason}", {
          name: PLATFORM_META[platform].label,
          reason: (error as TApiError).message,
        }),
      );
    }
  };
  return { connect, pendingPlatform: isPending ? variables : undefined };
}

/** The button for it, where a page has nothing to show without a channel. */
export function AddChannelButton(
  props: Pick<React.ComponentProps<typeof Button>, "variant" | "size">,
) {
  const pick = useAddChannel((s) => s.pick);
  return (
    <Button size="sm" {...props} onClick={pick}>
      <Icon icon="solar:add-linear" aria-hidden />
      {t("Add a channel")}
    </Button>
  );
}

/** Once in the app: the choice, and the steps that follow it. */
export function AddChannel() {
  const { picking, setup, setUp, open, close } = useAddChannel();
  const added = useAddedChannels();
  const { data: marketplaces } = useGetMarketplaceStatus();
  const { connect, pendingPlatform } = useMarketplaceConnect();
  const mayConnect = useMay()("connections", "edit");

  return (
    <>
      <Dialog open={picking} onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-w-md" aria-describedby={undefined}>
          <DialogHeader className="pb-0">
            <DialogTitle>{t("Add a channel")}</DialogTitle>
          </DialogHeader>
          <ul className="custom-scrollbar -mx-1 grid max-h-[70dvh] grid-cols-2 gap-2 overflow-y-auto p-1">
            {CHANNELS.map((channel) => {
              const platform = CHANNEL_PLATFORM[channel];
              const { label, logo } = PLATFORM_META[platform];
              return (
                <li key={channel}>
                  <button
                    type="button"
                    disabled={!!pendingPlatform}
                    onClick={() => {
                      // Another shop only takes the seller's yes. The first one
                      // still shows the keys, which nothing has proven yet.
                      if (
                        isMarketplacePlatform(platform) &&
                        mayConnect &&
                        marketplaces?.[platform].configured &&
                        added.includes(channel)
                      )
                        void connect(platform);
                      else setUp(CHANNEL_SERVICE[channel]);
                    }}
                    className="shadow-key hover:bg-accent/60 focus-visible:ring-ring/50 flex h-14 w-full items-center gap-3 rounded-xl border px-3.5 text-left text-sm font-medium transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none disabled:opacity-60"
                  >
                    <Icon icon={logo} className="size-6 shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {pendingPlatform === platform ? (
                      <Spinner className="text-muted-foreground" />
                    ) : added.includes(channel) ? (
                      <Icon
                        icon="solar:check-circle-bold"
                        className="text-success size-4 shrink-0"
                        aria-label={t("Added")}
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
            {COMING_CHANNELS().map(({ name, logo, colour }) => (
              <li
                key={name}
                className="bg-muted/70 text-subtle-foreground flex h-14 items-center gap-3 rounded-xl px-3.5 text-sm font-medium"
              >
                <Icon
                  icon={logo}
                  // Quiet: the ones that work are what someone came for.
                  className="size-6 shrink-0 opacity-55 grayscale-60"
                  style={{ color: colour }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{name}</span>
                  {/* Beside the name there is no room for it on a phone. */}
                  <span className="text-subtle-foreground text-2xs block font-normal md:hidden">
                    {t("Soon")}
                  </span>
                </span>
                <Badge
                  variant="outline"
                  className="text-subtle-foreground max-md:hidden"
                >
                  {t("Soon")}
                </Badge>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
      <ConnectionSheet
        open={setup}
        onOpen={open}
        onClose={close}
        onConnect={(platform) => void connect(platform)}
        connecting={!!pendingPlatform}
      />
    </>
  );
}
