import type { TAiProvider } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { cn } from "@/utils/classname";

/** In ink, all of them: a row of brands in their own colours is a circus. */
const LOGO: Record<TAiProvider, string> = {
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
};

export function ProviderLogo({
  provider,
  className,
}: {
  provider: TAiProvider;
  className?: string;
}) {
  return (
    <Icon
      icon={LOGO[provider]}
      className={cn("size-5 shrink-0", className)}
      aria-hidden
    />
  );
}
