"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icon";
import { Person } from "./person";

type TLine = { who: "AI" | "You" | "Sari"; text: string };

/** The last one is still being said. */
const SAID: TLine[] = [
  { who: "AI", text: "Hi, you're speaking with the assistant of Senja." },
  { who: "Sari", text: "Hi. Is my exchange on its way?" },
  { who: "AI", text: "It left this morning, and arrives tomorrow at noon." },
  { who: "Sari", text: "Could it come tonight?" },
  { who: "AI", text: "Tonight is not something I can…" },
];
const THEN: TLine[] = [
  { who: "You", text: "Hi Sari, Maya here. I'll send someone with it at 7." },
  { who: "Sari", text: "That would be perfect." },
];

const VOICE = [
  10, 18, 30, 22, 38, 52, 34, 20, 28, 46, 60, 44, 26, 14, 24, 40, 54, 36, 22,
  32, 50, 62, 42, 28, 16, 26, 44, 56, 38, 24, 12, 20, 34, 48, 30, 18,
];

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** A WhatsApp call the AI is on, for the visitor to cut into. */
export function Call() {
  const [isYours, setIsYours] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const [seconds, setSeconds] = useState(14);

  // The clock runs once someone is on the line.
  useEffect(() => {
    if (!isYours || isOver) return;
    const timer = setInterval(() => setSeconds((now) => now + 1), 1000);
    return () => clearInterval(timer);
  }, [isYours, isOver]);

  const lines = isYours ? [...SAID, ...THEN] : SAID;
  return (
    <section
      aria-labelledby="calls"
      className="dark text-foreground mx-2 mt-28 rounded-[1.75rem] bg-[#141416] md:mx-3 md:mt-40 dark:bg-[#232327]"
    >
      <div className="mx-auto grid w-[min(100%-2.5rem,77.5rem)] grid-cols-1 items-center gap-x-20 gap-y-12 py-16 md:w-[min(100%-5rem,77.5rem)] md:py-24 lg:grid-cols-[1fr_30rem]">
        <div>
          <h2 id="calls" className="type-section">
            <span className="block">The AI picks up calls.</span> You can cut
            in.
          </h2>
          <p className="type-lead text-muted-foreground mt-5 max-w-[34ch]">
            On WhatsApp, in a voice from ElevenLabs, Cartesia, Deepgram,
            Inworld, OpenAI or Gemini. Every word is on screen as it is said.
          </p>
          <div
            aria-hidden
            className="mt-12 hidden h-16 items-center gap-1 lg:flex"
          >
            {VOICE.map((height, i) => (
              <span
                key={i}
                className={
                  isYours
                    ? "bg-foreground w-1 rounded-full transition-colors duration-300"
                    : "bg-brand w-1 rounded-full transition-colors duration-300"
                }
                style={{ height }}
              />
            ))}
          </div>
        </div>

        <div className="bg-card shadow-float rounded-[1.25rem]">
          <div className="flex items-center gap-3 p-4">
            <Person name="Sari Wulandari" size={44} />
            <p className="mr-auto min-w-0 leading-tight">
              <span className="block truncate font-medium">Sari Wulandari</span>
              <span className="text-muted-foreground mt-0.5 flex items-center gap-1 text-[0.8125rem] tabular-nums">
                {isOver ? (
                  "Call ended"
                ) : isYours ? (
                  "You are talking"
                ) : (
                  <>
                    <Icon
                      name="solar:sparkles-bold"
                      className="text-brand-text size-3"
                    />
                    <span className="max-sm:sr-only">The AI is talking</span>
                  </>
                )}
                <span className="sm:ml-1.5">{clock(seconds)}</span>
              </span>
            </p>
            {isOver ? (
              <button
                type="button"
                onClick={() => {
                  setIsOver(false);
                  setIsYours(false);
                  setSeconds(14);
                }}
                className="border-input hover:bg-muted h-10 rounded-full border px-4 text-sm font-medium"
              >
                Again
              </button>
            ) : (
              <>
                {isYours ? null : (
                  <button
                    type="button"
                    onClick={() => setIsYours(true)}
                    className="bg-foreground text-background hover:bg-foreground/85 h-10 shrink-0 rounded-full px-4 text-sm font-medium transition-colors duration-150"
                  >
                    Take over
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Hang up"
                  title="Hang up"
                  onClick={() => setIsOver(true)}
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-[#c42f33] text-white"
                >
                  <Icon name="solar:end-call-bold" />
                </button>
              </>
            )}
          </div>
          <ol
            aria-live="polite"
            className="flex min-h-[17rem] flex-col gap-3 border-t p-4 text-[0.9375rem] leading-snug"
          >
            {lines.map(({ who, text }, i) => (
              <li
                key={text}
                className={
                  i >= SAID.length ? "arrive flex gap-3" : "flex gap-3"
                }
                style={
                  i > SAID.length ? { animationDelay: "1400ms" } : undefined
                }
              >
                <span
                  className={
                    who === "AI"
                      ? "text-brand-text w-10 shrink-0 font-medium"
                      : "text-muted-foreground w-10 shrink-0 font-medium"
                  }
                >
                  {who}
                </span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
