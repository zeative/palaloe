"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export const CHANNELS = [
  "whatsapp",
  "instagram",
  "facebook",
  "threads",
  "tiktok",
  "shopee",
  "tiktok-shop",
  "discord",
  "email",
] as const;
export type TChannel = (typeof CHANNELS)[number];

type ChannelStore = {
  channel: TChannel;
  setChannel: (channel: TChannel) => void;
  /** Which account of each was open last, where there are several. */
  accounts: Partial<Record<TChannel, string>>;
  setAccount: (channel: TChannel, id: string) => void;
};

export const useChannel = create<ChannelStore>()(
  persist(
    (set) => ({
      channel: "whatsapp",
      setChannel: (channel) => set({ channel }),
      accounts: {},
      setAccount: (channel, id) =>
        set(({ accounts }) => ({ accounts: { ...accounts, [channel]: id } })),
    }),
    {
      name: "palaloe.active-channel",
      // A value saved by another build may not be a channel any more.
      merge: (persisted, current) => {
        const { channel, accounts } = (persisted ??
          {}) as Partial<ChannelStore>;
        return {
          ...current,
          accounts: accounts ?? {},
          channel:
            channel && (CHANNELS as readonly string[]).includes(channel)
              ? channel
              : current.channel,
        };
      },
    },
  ),
);
