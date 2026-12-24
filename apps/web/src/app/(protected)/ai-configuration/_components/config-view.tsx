"use client";

import { PageHeader } from "@/components/page-header";
import { AiDefaults } from "./ai-defaults";
import { ChannelSettings } from "./channel-settings";

// Re-exported here because the AI agents dialog imports it from this path.
export { AVAILABLE_MODELS } from "./models";

export default function ConfigView() {
  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="AI Configuration"
        description="How the AI replies on each channel, and the defaults it runs with."
        className="pb-0"
      />
      <ChannelSettings />
      <AiDefaults />
    </section>
  );
}
