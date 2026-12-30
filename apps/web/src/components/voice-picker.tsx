"use client";

import {
  AI_PROVIDER_INFO,
  SPEAKERS,
  type TSpeaker,
  VOICE_AUTO,
  voiceRef,
} from "@palaloe/contracts";
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ProviderLogo } from "@/components/provider-logo";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { said, t } from "@/i18n";
import { useTryVoice, useVoices } from "@/services/voices";

/** Rows drawn at once; the search finds the others. */
const MOST = 80;

/** Every voice of everyone who is connected, to hear before it is chosen. */
export function VoicePicker({
  value,
  onChange,
  onConnect,
  trigger,
}: {
  /** VOICE_AUTO or "speaker:voice". */
  value: string;
  onChange: (value: string) => void;
  /** Offers those who have voices and are not connected yet. */
  onConnect?: (provider: TSpeaker) => void;
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { data, isError, refetch } = useVoices(open);
  const hello = useTryVoice();
  const query = search.trim().toLowerCase();

  const groups = useMemo(() => {
    const each = Math.floor(MOST / Math.max(1, data?.length ?? 1));
    return (data ?? []).map(({ speaker, voices, problem }) => {
      const all = voices.filter(
        ({ name, about }) =>
          !query ||
          name.toLowerCase().includes(query) ||
          about?.toLowerCase().includes(query),
      );
      const shown = all.slice(0, each);
      return { speaker, shown, hidden: all.length - shown.length, problem };
    });
  }, [data, query]);

  const missing =
    onConnect && data && !query
      ? SPEAKERS.filter((id) => !data.some(({ speaker }) => speaker === id))
      : [];

  const change = (isOpen: boolean) => {
    setOpen(isOpen);
    if (!isOpen) {
      hello.stop();
      setSearch("");
    }
  };
  const pick = (next: string) => {
    onChange(next);
    change(false);
  };
  const row =
    "hover:bg-accent has-focus-visible:bg-accent touch:min-h-12 flex min-h-10 w-full items-center gap-2 rounded-md pr-2 pl-1 text-sm";
  const press =
    "touch:min-h-12 flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none";

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" className="w-88 max-w-[92vw] p-0">
        <div className="flex h-10 items-center gap-2 border-b px-3">
          <Icon
            icon="solar:magnifier-linear"
            className="text-subtle-foreground size-4 shrink-0"
            aria-hidden
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Search voices")}
            aria-label={t("Search voices")}
            className="placeholder:text-subtle-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </div>
        <div className="custom-scrollbar max-h-80 overflow-y-auto p-1.5">
          {isError ? (
            <button
              type="button"
              className="text-muted-foreground w-full px-2 py-6 text-center text-sm"
              onClick={() => void refetch()}
            >
              {t("Couldn't load the voices. Try again")}
            </button>
          ) : !data ? (
            <div className="flex flex-col gap-1.5 p-1" aria-busy="true">
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : (
            <>
              {query ? null : (
                <div className={row}>
                  <button
                    type="button"
                    className={`${press} pl-2`}
                    onClick={() => pick(VOICE_AUTO)}
                  >
                    <span className="flex-1">{t("Automatic")}</span>
                    {value === VOICE_AUTO ? <Tick /> : null}
                  </button>
                </div>
              )}
              {groups.map(({ speaker, shown, hidden, problem }) =>
                shown.length > 0 || (problem && !query) ? (
                  <section
                    key={speaker}
                    aria-label={AI_PROVIDER_INFO[speaker].name}
                  >
                    <p className="text-subtle-foreground flex items-center gap-1.5 px-2 pt-2.5 pb-1 text-xs">
                      <ProviderLogo provider={speaker} className="size-3.5" />
                      {AI_PROVIDER_INFO[speaker].name}
                    </p>
                    {problem ? (
                      <p className="text-destructive px-2 py-1.5 text-xs">
                        {said(problem)}
                      </p>
                    ) : null}
                    {shown.map(({ id, name, about }) => {
                      const ref = voiceRef(speaker, id);
                      const isOn = hello.now?.voice === ref;
                      return (
                        <div key={ref} className={row}>
                          <button
                            type="button"
                            aria-label={
                              isOn ? t("Stop") : t("Listen to {name}", { name })
                            }
                            className="tap text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 touch:size-10 grid size-7 shrink-0 place-items-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
                            onClick={() => void hello.play(ref)}
                          >
                            <Icon
                              icon={
                                isOn
                                  ? hello.now?.isLoading
                                    ? "solar:loader-linear"
                                    : "solar:stop-bold"
                                  : "solar:play-bold"
                              }
                              className={
                                isOn && hello.now?.isLoading
                                  ? "size-3.5 animate-spin"
                                  : "size-3.5"
                              }
                              aria-hidden
                            />
                          </button>
                          <button
                            type="button"
                            className={press}
                            onClick={() => pick(ref)}
                          >
                            <span className="truncate">{name}</span>
                            <span className="text-subtle-foreground ml-auto truncate pl-2 text-xs">
                              {about}
                            </span>
                            {ref === value ? <Tick /> : null}
                          </button>
                        </div>
                      );
                    })}
                    {hidden > 0 ? (
                      <p className="text-subtle-foreground px-2 py-1.5 text-xs">
                        {t("{n} more, search to find them", { n: hidden })}
                      </p>
                    ) : null}
                  </section>
                ) : null,
              )}
              {missing.length > 0 ? (
                <p className="text-subtle-foreground px-2 pt-2.5 pb-1 text-xs">
                  {t("Connect another")}
                </p>
              ) : null}
              {missing.map((speaker) => (
                <div key={speaker} className={row}>
                  <button
                    type="button"
                    className={`${press} pl-2`}
                    onClick={() => {
                      change(false);
                      onConnect?.(speaker);
                    }}
                  >
                    <ProviderLogo provider={speaker} className="size-4" />
                    <span className="flex-1">
                      {AI_PROVIDER_INFO[speaker].name}
                    </span>
                    <Icon
                      icon="solar:add-linear"
                      className="text-subtle-foreground size-4"
                      aria-hidden
                    />
                  </button>
                </div>
              ))}
              {query && groups.every(({ shown }) => shown.length === 0) ? (
                <p className="text-muted-foreground px-2 py-6 text-center text-sm">
                  {t("No voice like that")}
                </p>
              ) : null}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const Tick = () => (
  <Icon
    icon="solar:check-linear"
    className="size-4 shrink-0"
    aria-label={t("Chosen")}
  />
);
