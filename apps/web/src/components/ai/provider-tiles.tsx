"use client";

import {
  AI_PROVIDER_INFO,
  SPEAKERS,
  type TAiProviders,
  type TProvider,
} from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { ProviderLogo } from "@/components/provider-logo";
import { StatusGlyph } from "@/components/status";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import { connectionOf } from "@/services/ai-providers";
import { cn } from "@/utils/classname";

/** Whoever can give it a voice. */
export const SPEAKING: readonly TProvider[] = SPEAKERS;

/** Who can be connected, and who is; pressing one opens its key. */
export const ProviderTiles = ({
  providers,
  data,
  onOpen,
}: {
  providers: readonly TProvider[];
  /** Left out while it loads. */
  data?: TAiProviders;
  /** Left out for whoever may not. */
  onOpen?: (provider: TProvider) => void;
}) => (
  <ul className="grid grid-cols-2 gap-2 @2xl:grid-cols-3">
    {providers.map((provider) =>
      data ? (
        <ProviderTile
          key={provider}
          provider={provider}
          data={data}
          disabled={!onOpen}
          onOpen={() => onOpen?.(provider)}
        />
      ) : (
        <li key={provider}>
          <Skeleton className="h-14 w-full rounded-xl" />
        </li>
      ),
    )}
  </ul>
);

function ProviderTile({
  provider,
  data,
  disabled,
  onOpen,
}: {
  provider: TProvider;
  data: TAiProviders;
  disabled: boolean;
  onOpen: () => void;
}) {
  const connection = connectionOf(data, provider);
  const { name } = AI_PROVIDER_INFO[provider];
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onOpen}
        className={cn(
          "focus-visible:ring-ring/50 enabled:hover:border-subtle-foreground/50 flex h-14 w-full items-center gap-3 rounded-xl border px-3.5 text-left transition-[background-color,border-color] duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none",
          connection ? "border-input" : "text-muted-foreground",
        )}
      >
        <ProviderLogo provider={provider} />
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-sm font-medium",
            connection && "text-foreground",
          )}
        >
          {name}
        </span>
        {connection ? (
          <StatusGlyph
            shape={connection.problem ? "failed" : "done"}
            className="size-[1.125rem]"
          />
        ) : disabled ? null : (
          <Icon
            icon="solar:add-linear"
            className="text-subtle-foreground size-4"
            aria-hidden
          />
        )}
        <span className="sr-only">
          {connection ? t("Connected") : t("Not connected")}
        </span>
      </button>
    </li>
  );
}
