import { clsx } from "clsx";
import { Icon } from "./icon";

export type TSource = { kind: "faq" | "document" | "order"; title: string };

const SOURCE_ICON: Record<TSource["kind"], string> = {
  faq: "solar:question-circle-linear",
  document: "solar:book-2-linear",
  order: "solar:shop-2-linear",
};

/**
 * One message, drawn as the inbox draws it: the customer on the left, the shop
 * on the right on a wash of its own colour, the AI with its name and what it
 * went by.
 */
export function Message({
  by,
  name = "Palaloe AI",
  time,
  source,
  quote,
  foot,
  isLarge = false,
  className,
  children,
}: {
  by: "them" | "ai" | "team";
  /** What the AI is called. */
  name?: string;
  time?: string;
  source?: TSource;
  /** What it answers: a comment, for one. */
  quote?: { who: string; text: string };
  foot?: React.ReactNode;
  /** For the page itself, rather than an inbox on it. */
  isLarge?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const isOurs = by !== "them";
  return (
    <div
      className={clsx(
        "flex max-w-[85%] flex-col",
        isOurs ? "ml-auto items-end" : "mr-auto items-start",
        className,
      )}
    >
      <div
        className={clsx(
          isLarge
            ? "rounded-[1.25rem] px-4 py-2.5 text-[1.0625rem] leading-[1.45]"
            : "rounded-2xl px-3 py-2 text-[0.875rem] leading-[1.4]",
          isOurs ? "bg-brand-soft" : "bg-muted",
        )}
      >
        {by === "ai" ? (
          <span className="text-brand-text mb-0.5 flex items-center gap-1 text-xs leading-4 font-semibold">
            <Icon name="solar:sparkles-bold" className="size-3" />
            {name}
          </span>
        ) : null}
        {quote ? (
          <span className="bg-foreground/[0.055] mb-1.5 block rounded-lg px-2.5 py-1.5 text-xs">
            <b className="font-semibold">{quote.who}</b>
            <span className="text-muted-foreground block">{quote.text}</span>
          </span>
        ) : null}
        {children}
        {time ? (
          <span className="text-muted-foreground text-2xs float-right mt-[0.4375rem] -mr-0.5 ml-2.5 flex items-center gap-1 leading-none tabular-nums">
            {time}
            {isOurs ? (
              <Icon
                name="solar:check-read-linear"
                className="text-info size-3.5"
              />
            ) : null}
          </span>
        ) : null}
      </div>
      {source || foot ? (
        <div
          className={clsx(
            "flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-1",
            isLarge ? "mt-2 text-[0.8125rem]" : "mt-1.5 text-xs",
          )}
        >
          {source ? (
            <>
              <span className="text-subtle-foreground">Based on</span>
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Icon name={SOURCE_ICON[source.kind]} className="size-3.5" />
                {source.title}
              </span>
            </>
          ) : null}
          {foot}
        </div>
      ) : null}
    </div>
  );
}

/** Someone is writing. */
export function Typing({ name }: { name: string }) {
  return (
    <div className="arrive bg-brand-soft ml-auto rounded-2xl px-3 py-2">
      <span className="text-brand-text flex items-center gap-1 text-xs leading-4 font-semibold">
        <Icon name="solar:sparkles-bold" className="size-3" />
        {name}
      </span>
      <span className="flex h-5 items-center gap-1">
        {[0, 160, 320].map((delay) => (
          <span
            key={delay}
            className="bg-foreground size-1.5 rounded-full"
            style={{ animation: `typing 1.1s ${delay}ms infinite` }}
          />
        ))}
      </span>
    </div>
  );
}
