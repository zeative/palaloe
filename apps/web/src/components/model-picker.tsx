"use client";

import {
  AI_PROVIDER_INFO,
  type TAiProvider,
  type TAiProviderConnection,
  modelRef,
  parseModelRef,
} from "@palaloe/contracts";
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ProviderLogo } from "@/components/provider-logo";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { t } from "@/i18n";
import { modelName, useAiProviders } from "@/services/ai-providers";
import { cn } from "@/utils/classname";

/** The providers that have models to search with. */
const CAN_EMBED: readonly TAiProvider[] = [
  "openai",
  "google",
  "mistral",
  "qwen",
  "openrouter",
  "custom",
];

/** Rows drawn at once; the search finds the others. */
const MOST = 60;

type TOption = { ref: string; id: string; name: string };

/** What a list is of: models that answer, or that search. */
type TOf = "models" | "embeddings";

function optionsOf(connection: TAiProviderConnection, of: TOf): TOption[] {
  return connection[of].map(({ id, name }) => ({
    ref: modelRef(connection.id, id),
    id,
    name,
  }));
}

/**
 * Any model of any connected provider. The lists are the providers' own; what
 * is not on one can be typed, for a server that has no list.
 */
export function ModelPicker({
  value,
  onChange,
  of = "models",
  emptyLabel,
  others = [],
  onConnect,
  trigger,
  className,
  id,
}: {
  /** "provider:model"; null follows the default. */
  value: string | null;
  onChange: (value: string | null) => void;
  /** Offers "no model of its own", and says what that means. */
  emptyLabel?: string;
  of?: TOf;
  /** Choices that are no model. */
  others?: readonly { value: string; label: string }[];
  /** Offers the providers that have one and are not connected yet. */
  onConnect?: (provider: TAiProvider) => void;
  /** Instead of the field, where the model is named beside it. */
  trigger?: React.ReactElement;
  className?: string;
  id?: string;
}) {
  const { data } = useAiProviders();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const chosen = value ? parseModelRef(value) : null;
  const query = search.trim().toLowerCase();

  const groups = useMemo(() => {
    const connections = (data?.connections ?? []).filter(
      // Of those that answer, a server without a list still takes a name.
      (one) => of === "models" || CAN_EMBED.includes(one.id),
    );
    const each = Math.floor(MOST / Math.max(1, connections.length));
    return connections.map((connection) => {
      const all = optionsOf(connection, of).filter(
        ({ id, name }) =>
          !query ||
          id.toLowerCase().includes(query) ||
          name.toLowerCase().includes(query),
      );
      const shown = all.slice(0, each);
      return { connection, shown, hidden: all.length - shown.length };
    });
  }, [data, query, of]);
  const missing =
    of === "embeddings" && onConnect && data && !query
      ? CAN_EMBED.filter((id) => !data.connections.some((one) => one.id === id))
      : [];
  const found = groups.some(({ shown }) => shown.length > 0);

  const pick = (next: string | null) => {
    onChange(next);
    setOpen(false);
    setSearch("");
  };

  const row =
    "hover:bg-accent focus-visible:bg-accent touch:h-11 flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm focus-visible:outline-none";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <button
            type="button"
            id={id}
            className={cn(
              "border-input bg-background shadow-key hover:border-subtle-foreground/50 focus-visible:border-ring focus-visible:ring-ring/10 flex h-9 min-w-0 items-center gap-2 rounded-md border px-3 text-sm transition-colors focus-visible:ring-3 focus-visible:outline-none",
              className,
            )}
          >
            {chosen ? (
              <ProviderLogo provider={chosen.provider} className="size-4" />
            ) : null}
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-left",
                !chosen && "text-muted-foreground",
              )}
            >
              {value
                ? modelName(value, data)
                : (emptyLabel ?? t("Choose a model"))}
            </span>
            <Icon
              icon="solar:alt-arrow-down-linear"
              className="text-subtle-foreground size-3.5 shrink-0"
              aria-hidden
            />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex h-10 items-center gap-2 border-b px-3">
          <Icon
            icon="solar:magnifier-linear"
            className="text-subtle-foreground size-4 shrink-0"
            aria-hidden
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              const first = groups.find(({ shown }) => shown.length > 0);
              if (query && first) pick(first.shown[0]!.ref);
            }}
            placeholder={t("Search models")}
            aria-label={t("Search models")}
            className="placeholder:text-subtle-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </div>
        <div className="custom-scrollbar max-h-80 overflow-y-auto p-1.5">
          {emptyLabel && !query ? (
            <button type="button" className={row} onClick={() => pick(null)}>
              <span className="flex-1">{emptyLabel}</span>
              {value === null ? <Tick /> : null}
            </button>
          ) : null}
          {query
            ? null
            : others.map((one) => (
                <button
                  key={one.value}
                  type="button"
                  className={row}
                  onClick={() => pick(one.value)}
                >
                  <span className="flex-1">{one.label}</span>
                  {value === one.value ? <Tick /> : null}
                </button>
              ))}
          {groups.map(({ connection, shown, hidden }) => (
            <div key={connection.id}>
              {shown.length > 0 || (query && connection[of].length === 0) ? (
                <p className="text-subtle-foreground flex items-center gap-1.5 px-2 pt-2.5 pb-1 text-xs">
                  <ProviderLogo provider={connection.id} className="size-3.5" />
                  {AI_PROVIDER_INFO[connection.id].name}
                </p>
              ) : null}
              {shown.map(({ ref, name, id: model }) => (
                <button
                  key={ref}
                  type="button"
                  title={model}
                  className={row}
                  onClick={() => pick(ref)}
                >
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {ref === value ? <Tick /> : null}
                </button>
              ))}
              {hidden > 0 ? (
                <p className="text-subtle-foreground px-2 py-1.5 text-xs">
                  {t("{n} more, search to find them", { n: hidden })}
                </p>
              ) : null}
              {/* Not on its list, or it has none: the name as typed. */}
              {query &&
              !shown.some(({ id: model }) => model === search.trim()) &&
              (connection[of].length === 0 || !found) ? (
                <button
                  type="button"
                  className={row}
                  onClick={() => pick(modelRef(connection.id, search.trim()))}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {connection[of].length === 0
                      ? t("Use “{model}”", { model: search.trim() })
                      : t("Use “{model}” on {provider}", {
                          model: search.trim(),
                          provider: AI_PROVIDER_INFO[connection.id].name,
                        })}
                  </span>
                </button>
              ) : null}
            </div>
          ))}
          {missing.length > 0 ? (
            <p className="text-subtle-foreground px-2 pt-2.5 pb-1 text-xs">
              {t("Connect another")}
            </p>
          ) : null}
          {missing.map((provider) => (
            <button
              key={provider}
              type="button"
              className={row}
              onClick={() => {
                setOpen(false);
                onConnect?.(provider);
              }}
            >
              <ProviderLogo provider={provider} className="size-4" />
              <span className="flex-1">{AI_PROVIDER_INFO[provider].name}</span>
              <Icon
                icon="solar:add-linear"
                className="text-subtle-foreground size-4"
                aria-hidden
              />
            </button>
          ))}
          {data && groups.length === 0 && missing.length === 0 ? (
            <p className="text-muted-foreground px-2 py-6 text-center text-sm">
              {of === "models"
                ? t("No provider connected yet")
                : t("None of your providers has one")}
            </p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Tick() {
  return (
    <Icon
      icon="solar:check-linear"
      className="size-4 shrink-0"
      aria-label={t("Chosen")}
    />
  );
}
