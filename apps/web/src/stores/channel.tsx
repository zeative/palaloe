"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export const CHANNELS = [
  "whatsapp",
  "instagram",
  "tiktok",
  "shopee",
  "tiktok-shop",
  "email",
] as const;
export type TChannel = (typeof CHANNELS)[number];

type ChannelStore = {
  channel: TChannel;
  setChannel: (channel: TChannel) => void;
};

export const useChannel = create<ChannelStore>()(
  persist(
    (set) => ({
      channel: "whatsapp",
      setChannel: (channel) => set({ channel }),
    }),
    {
      name: "palaloe.active-channel",
      // A value saved by another build may not be a channel any more.
      merge: (persisted, current) => {
        const channel = (persisted as Partial<ChannelStore> | undefined)
          ?.channel;
        return {
          ...current,
          channel:
            channel && (CHANNELS as readonly string[]).includes(channel)
              ? channel
              : current.channel,
        };
      },
    },
  ),
);
