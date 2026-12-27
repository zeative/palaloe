import type { TProvider } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { cn } from "@/utils/classname";

/** In ink, all of them: a row of brands in their own colours is a circus. */
const LOGO: Record<TProvider, string> = {
  openai: "simple-icons:openai",
  anthropic: "simple-icons:claude",
  google: "simple-icons:googlegemini",
  openrouter: "simple-icons:openrouter",
  qwen: "simple-icons:qwen",
  deepseek: "simple-icons:deepseek",
  mistral: "simple-icons:mistralai",
  groq: "bxl:groq-ai",
  xai: "bxl:grok",
  custom: "solar:server-minimalistic-linear",
  elevenlabs: "simple-icons:elevenlabs",
  cartesia: "logos:cartesia-icon",
  deepgram: "simple-icons:deepgram",
  inworld: "solar:soundwave-linear",
};

export function ProviderLogo({
  provider,
  className,
}: {
  provider: TProvider;
  className?: string;
}) {
  return (
    <Icon
      icon={LOGO[provider]}
      className={cn(
        "size-5 shrink-0",
        LOGO[provider].startsWith("logos:") && "*:fill-current",
        className,
      )}
      aria-hidden
    />
  );
}
