"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { create } from "zustand";
import { Icon } from "@/components/icon";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { find } from "@/constants/find";
import { t } from "@/i18n";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";

export const useFind = create<{
  isOpen: boolean;
  setOpen: (isOpen: boolean) => void;
}>((set) => ({ isOpen: false, setOpen: (isOpen) => set({ isOpen }) }));

/** To any page or setting, by whatever name comes to mind. Ctrl or ⌘ and K. */
export function Find() {
  const { isOpen, setOpen } = useFind();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || event.altKey || event.shiftKey)
        return;
      if (!event.metaKey && !event.ctrlKey) return;
      event.preventDefault();
      setOpen(!useFind.getState().isOpen);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className="gap-0 self-start overflow-hidden p-0 max-md:pt-0 md:mt-[12vh]"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{t("Find a page or a setting")}</DialogTitle>
        </DialogHeader>
        <Search onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Search({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const may = useMay();
  const list = useId();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const found = find(query, may);
  const go = (url: string) => {
    onDone();
    router.push(url);
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && found.length > 0) {
      event.preventDefault();
      setAt((at + step + found.length) % found.length);
    }
    if (event.key === "Enter" && found[at]) {
      event.preventDefault();
      go(found[at].url);
    }
  };

  return (
    <>
      <div className="flex h-13 items-center gap-3 border-b px-4.5">
        <Icon
          icon="solar:magnifier-linear"
          className="text-subtle-foreground size-4.5 shrink-0"
          aria-hidden
        />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls={list}
          aria-activedescendant={found[at] ? `${list}-${at}` : undefined}
          aria-label={t("Find a page or a setting")}
          placeholder={t("Find a setting")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
          className="placeholder:text-subtle-foreground min-w-0 flex-1 bg-transparent text-base outline-none"
        />
      </div>
      <ul
        id={list}
        role="listbox"
        className="flex min-h-24 flex-col p-1.5 max-md:min-h-80"
      >
        {found.map(({ url, title, where, icon }, i) => (
          <li
            key={url}
            id={`${list}-${i}`}
            role="option"
            aria-selected={i === at}
            onMouseMove={() => setAt(i)}
            onClick={() => go(url)}
            className={cn(
              "touch:h-12 flex h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm",
              i === at && "bg-accent",
            )}
          >
            <Icon
              icon={icon}
              className="text-muted-foreground size-4.5 shrink-0"
              aria-hidden
            />
            <span className="truncate">{title}</span>
            <span className="text-subtle-foreground ml-auto shrink-0 pl-3 text-xs">
              {where}
            </span>
          </li>
        ))}
        {found.length === 0 ? (
          <li className="text-muted-foreground m-auto text-sm">
            {t("Nothing found")}
          </li>
        ) : null}
      </ul>
    </>
  );
}
