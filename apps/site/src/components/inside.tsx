"use client";

import { clsx } from "clsx";
import { useRef, useState } from "react";

export type TView = { id: string; name: string; line: string };

/** The screens of the app, one at a time. The pictures come from the server. */
export function Inside({
  views,
  children,
}: {
  views: TView[];
  /** One for each view, in their order. */
  children: React.ReactNode[];
}) {
  const [picked, setPicked] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: React.KeyboardEvent) {
    const to = {
      ArrowRight: (picked + 1) % views.length,
      ArrowLeft: (picked - 1 + views.length) % views.length,
      Home: 0,
      End: views.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setPicked(to);
    tabs.current[to]?.focus();
  }

  return (
    <>
      <div
        role="tablist"
        aria-label="Screens"
        onKeyDown={onKeyDown}
        className="no-bar -mx-5 mt-10 flex gap-1 overflow-x-auto px-5 py-1 md:-mx-10 md:mt-12 md:px-10 lg:mx-0 lg:-ml-4 lg:px-0"
      >
        {views.map(({ id, name }, i) => (
          <button
            key={id}
            ref={(tab) => {
              tabs.current[i] = tab;
            }}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-controls={`view-${id}`}
            aria-selected={i === picked}
            tabIndex={i === picked ? 0 : -1}
            onClick={() => setPicked(i)}
            className={clsx(
              "h-10 shrink-0 rounded-full px-4 text-[0.9375rem] font-medium transition-colors duration-150 focus-visible:outline-offset-0",
              i === picked
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {name}
          </button>
        ))}
      </div>
      {views.map(({ id, line }, i) => (
        <div
          key={id}
          role="tabpanel"
          id={`view-${id}`}
          aria-labelledby={`tab-${id}`}
          hidden={i !== picked}
          className="mt-6"
        >
          <p className="type-lead">{line}</p>
          <div className="bg-rail shadow-window mt-6 overflow-hidden rounded-2xl md:rounded-[1.25rem]">
            {children[i]}
          </div>
        </div>
      ))}
    </>
  );
}
