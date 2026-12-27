"use client";

import {
  type TLinkLook,
  lookAtLink,
  whyOfLink,
} from "@palaloe/contracts/links";
import { clsx } from "clsx";
import { useId, useState } from "react";
import { Icon } from "./icon";

const EXAMPLES = [
  "tokopedia-gift.com/claim",
  "sh0pee.com/flash-sale",
  "bca.co.id@pay-now.top",
  "bit.ly/3xYz9",
  "tokopedia.com/kopi-senja",
];

const withScheme = (text: string) =>
  /^https?:\/\//i.test(text) ? text : `https://${text}`;

type TSaid = { link: string; look: TLinkLook | null } | null;

function lookAt(text: string): TSaid {
  const link = withScheme(text.trim());
  const isLink = URL.canParse(link) && new URL(link).hostname.includes(".");
  return isLink ? { link, look: lookAtLink(link) } : null;
}

/** The app's own rules (packages/contracts), here on the page: nothing is sent. */
export function TryLink() {
  const id = useId();
  const [text, setText] = useState(EXAMPLES[0]!);
  const said = lookAt(text);
  return (
    <div className="mt-8">
      <label
        htmlFor={id}
        className="writes bg-card shadow-float flex h-14 items-center gap-3 rounded-2xl px-4"
      >
        <Icon
          name="solar:link-minimalistic-2-linear"
          className="text-subtle-foreground size-5"
        />
        <span className="sr-only">A link a customer sent</span>
        <input
          id={id}
          value={text}
          maxLength={500}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          inputMode="url"
          placeholder="Paste a link"
          onChange={(event) => setText(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[1.0625rem]"
        />
      </label>
      <Said said={said} />
      <ul className="mt-6 flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <li key={example}>
            <button
              type="button"
              aria-pressed={text === example}
              onClick={() => setText(example)}
              className="border-input hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:border-foreground h-9 max-w-full truncate rounded-full border px-3.5 text-[0.875rem] font-medium transition-colors duration-150"
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Said({ said }: { said: TSaid }) {
  const look = said?.look;
  const isTrick = look?.verdict === "dangerous";
  const host = look?.host ?? (said ? new URL(said.link).hostname : "");
  return (
    <div
      aria-live="polite"
      className={clsx(
        "mt-3 flex min-h-24 items-center gap-4 rounded-2xl p-5 transition-colors duration-300",
        !look && "bg-muted",
        look && (isTrick ? "bg-destructive-soft" : "bg-brand-soft"),
      )}
    >
      {said ? (
        <>
          <Icon
            name={
              isTrick
                ? "solar:shield-cross-linear"
                : look
                  ? "solar:shield-warning-linear"
                  : "solar:shield-minimalistic-linear"
            }
            className={clsx(
              "size-8",
              isTrick
                ? "text-destructive"
                : look
                  ? "text-brand-text"
                  : "text-subtle-foreground",
            )}
          />
          <p className="min-w-0">
            <span className="font-display block text-[1.25rem] leading-snug font-bold tracking-[-0.02em]">
              {look ? whyOfLink(look) : "Nothing odd about it"}
            </span>
            <span className="text-muted-foreground block truncate">
              {look ? "Goes to " : "Really is "}
              {host.replace(/^www\./, "")}
            </span>
          </p>
        </>
      ) : (
        <p className="text-muted-foreground">Paste a link to see</p>
      )}
    </div>
  );
}
