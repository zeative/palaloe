"use client";

import { Page } from "@/components/page";
import { AiDefaults } from "./ai-defaults";
import { ChannelSettings } from "./channel-settings";
import { Providers } from "./providers";

export default function ConfigView() {
  return (
    <Page narrow>
      <Providers />
      <ChannelSettings />
      <AiDefaults />
    </Page>
  );
}
