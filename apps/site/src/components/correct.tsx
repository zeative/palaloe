"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icon";
import { Message } from "./message";

const QUESTION = "Are you open on Sundays?";

/**
 * An answer someone put right, and the next customer who gets theirs. The
 * visitor can put it right in words of their own.
 */
export function Correct() {
  const [answer, setAnswer] = useState(
    "We're closed on Sundays. Monday to Saturday, 9 to 6.",
  );
  const [draft, setDraft] = useState<string | null>(null);
  const [times, setTimes] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const isWriting = draft !== null;

  useEffect(() => {
    if (isWriting) field.current?.focus({ preventScroll: true });
  }, [isWriting]);

  return (
    <div className="flex flex-col gap-3">
      <Message isLarge by="them">
        {QUESTION}
      </Message>
      <Message
        isLarge
        by="ai"
        foot={
          <>
            <span className="text-success flex items-center gap-1 font-medium">
              <Icon name="solar:check-linear" className="size-3.5" />
              Corrected
            </span>
            {isWriting ? null : (
              <button
                type="button"
                onClick={() => setDraft(answer)}
                className="border-input shadow-key hover:bg-muted flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-medium transition-colors duration-150"
              >
                <Icon name="solar:pen-2-linear" className="size-3.5" />
                Correct it yourself
              </button>
            )}
          </>
        }
      >
        <s className="text-muted-foreground">Yes, every day from 9 to 6.</s>
      </Message>

      {isWriting ? (
        <form
          className="arrive writes bg-card shadow-float rounded-2xl p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.trim()) {
              setAnswer(draft.trim());
              setTimes(times + 1);
            }
            setDraft(null);
          }}
        >
          <textarea
            ref={field}
            rows={2}
            maxLength={160}
            value={draft}
            aria-label="What it should have said"
            onChange={(event) => setDraft(event.target.value)}
            className="w-full resize-none rounded-lg bg-transparent px-2 py-1 text-base leading-snug md:text-[0.875rem]"
          />
          <span className="flex justify-end">
            <button
              type="submit"
              className="bg-foreground text-background h-8 rounded-lg px-3 text-[0.8125rem] font-medium"
            >
              Save
            </button>
          </span>
        </form>
      ) : null}

      <p className="text-muted-foreground my-3 flex items-center gap-4 text-xs before:h-px before:flex-1 before:bg-(--border) after:h-px after:flex-1 after:bg-(--border)">
        The next customer
      </p>
      <Message isLarge by="them">
        open this sunday?
      </Message>
      <div aria-live="polite" key={times} className={times ? "arrive" : ""}>
        <Message isLarge by="ai" source={{ kind: "faq", title: QUESTION }}>
          {answer}
        </Message>
      </div>
    </div>
  );
}
