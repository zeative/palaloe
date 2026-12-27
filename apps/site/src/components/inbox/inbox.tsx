"use client";

import { clsx } from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/reduced-motion";
import { BrandMark } from "../brand";
import { Icon } from "../icon";
import { Message, Typing } from "../message";
import { LOGO, Person } from "../person";
import { CHATS, TOUR, type TChat, type TItem } from "./chats";

const AI = "Palaloe AI";
type THandler = "ai" | "escalated" | "mine" | "nobody" | "ended";

const HANDLER: Record<THandler, { icon: string; label: string; tone: string }> =
  {
    ai: {
      icon: "solar:sparkles-linear",
      label: "AI replying",
      tone: "bg-brand-soft text-brand-text",
    },
    escalated: {
      icon: "solar:danger-circle-linear",
      label: "Escalated",
      tone: "bg-destructive-soft text-destructive",
    },
    mine: {
      icon: "solar:user-rounded-linear",
      label: "You're replying",
      tone: "bg-muted text-foreground",
    },
    nobody: {
      icon: "solar:user-plus-rounded-linear",
      label: "Unassigned",
      tone: "bg-muted text-foreground",
    },
    ended: {
      icon: "solar:check-linear",
      label: "Ended",
      tone: "bg-muted text-foreground",
    },
  };

/** How long before the next one: people read, and take a moment to write. */
function pauseBefore(item: TItem) {
  if (item.by === "ai") return 2000;
  if (item.by === "team") return 2400;
  if (item.by === "them") return 1700;
  return 1100;
}

function handlerOf(chat: TChat, items: TItem[], isTaken: boolean): THandler {
  if (isTaken || items.some((item) => item.by === "taken")) return "mine";
  if (items.some((item) => item.by === "handover")) return "escalated";
  return chat.handler;
}

/**
 * An inbox that works: seven made-up chats, one for each way in. It plays two
 * of them, and every one can be opened, taken over and answered.
 */
export function Inbox() {
  const [openId, setOpenId] = useState(TOUR[0]!);
  const [shown, setShown] = useState<Record<string, number>>({});
  const [replies, setReplies] = useState<Record<string, string[]>>({});
  const [taken, setTaken] = useState<Record<string, boolean>>({});
  const [seen, setSeen] = useState<string[]>([TOUR[0]!]);
  const [isTyping, setIsTyping] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isTouring, setIsTouring] = useState(true);
  const [isInView, setIsInView] = useState(false);
  const [draft, setDraft] = useState("");
  const isStill = useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  const chat = CHATS.find(({ id }) => id === openId)!;
  const countOf = (one: TChat) =>
    isStill && seen.includes(one.id)
      ? one.items.length
      : (shown[one.id] ?? one.start);
  const count = countOf(chat);
  const next = taken[chat.id] ? undefined : chat.items[count];
  const items = chat.items.slice(0, count);
  const mine = replies[chat.id] ?? [];
  const handler = handlerOf(chat, items, !!taken[chat.id]);
  const isPlaying = isInView && !isPaused && !isStill;

  const open = useCallback((id: string) => {
    setOpenId(id);
    setDraft("");
    setSeen((all) => (all.includes(id) ? all : [...all, id]));
  }, []);

  useEffect(() => {
    const watcher = new IntersectionObserver(
      ([entry]) => setIsInView(!!entry?.isIntersecting),
      { threshold: 0.2 },
    );
    if (frame.current) watcher.observe(frame.current);
    return () => watcher.disconnect();
  }, []);

  // The next message, or the next chat of the tour.
  useEffect(() => {
    if (!isPlaying) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (next) {
      const wait = pauseBefore(next);
      if (next.by === "ai")
        timers.push(setTimeout(() => setIsTyping(true), 600));
      timers.push(
        setTimeout(() => {
          setIsTyping(false);
          setShown((all) => ({ ...all, [chat.id]: count + 1 }));
        }, wait),
      );
    } else if (isTouring) {
      const following = TOUR[TOUR.indexOf(chat.id) + 1];
      timers.push(
        setTimeout(() => {
          if (following) open(following);
          else setIsTouring(false);
        }, 3200),
      );
    }
    return () => {
      for (const timer of timers) clearTimeout(timer);
      setIsTyping(false);
    };
  }, [isPlaying, next, chat.id, count, isTouring, open]);

  // Follow the newest message, inside the thread only.
  useEffect(() => {
    const box = thread.current;
    box?.scrollTo({ top: box.scrollHeight });
  }, [chat.id, count, mine.length, isTyping]);

  function pick(id: string) {
    setIsTouring(false);
    open(id);
  }
  function take() {
    setIsTouring(false);
    setTaken((all) => ({ ...all, [chat.id]: true }));
    field.current?.focus({ preventScroll: true });
  }
  function send(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setIsTouring(false);
    setTaken((all) => ({ ...all, [chat.id]: true }));
    setReplies((all) => ({ ...all, [chat.id]: [...mine, text] }));
    setDraft("");
  }

  const isMoving = !!next || isTouring;

  return (
    <div ref={frame}>
      <div
        role="group"
        aria-label="A sample inbox you can try"
        className="bg-rail text-foreground shadow-window flex h-[35rem] flex-col overflow-hidden rounded-[1.25rem] p-2 md:h-[38rem] md:flex-row"
      >
        <Rail />
        <ul className="no-bar flex shrink-0 gap-1 overflow-x-auto px-1 pt-1 pb-2 md:w-[17rem] md:flex-col md:overflow-y-auto md:pt-0 md:pr-2 md:pb-0 lg:w-72">
          <li
            aria-hidden
            className="font-display hidden h-11 shrink-0 items-center px-2.5 text-base font-bold tracking-[-0.02em] md:flex"
          >
            Inbox
          </li>
          {CHATS.map((one) => (
            <Row
              key={one.id}
              chat={one}
              isOpen={one.id === chat.id}
              isNew={!seen.includes(one.id)}
              items={one.items.slice(0, countOf(one))}
              reply={replies[one.id]?.at(-1)}
              isTaken={!!taken[one.id]}
              onOpen={() => pick(one.id)}
            />
          ))}
        </ul>

        <div className="bg-background shadow-lift flex min-h-0 min-w-0 flex-1 rounded-[0.875rem]">
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex shrink-0 items-center gap-2.5 px-3 py-2.5 md:px-4">
              <Person name={chat.name} size={36} />
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-2 text-[0.9375rem] leading-5 font-medium">
                  <span className="truncate">{chat.name}</span>
                  <Handler handler={handler} />
                </p>
                <p className="text-muted-foreground flex items-center gap-1 text-xs">
                  <Icon name={LOGO[chat.channel]} className="size-3" />
                  <span className="truncate">{chat.handle}</span>
                </p>
              </div>
              {(handler === "ai" || handler === "escalated") && !chat.closed ? (
                <button
                  type="button"
                  onClick={take}
                  className={clsx(
                    "h-8 shrink-0 rounded-lg px-3 text-[0.8125rem] font-medium transition-colors duration-150",
                    handler === "escalated"
                      ? "bg-foreground text-background hover:bg-foreground/85"
                      : "shadow-key border-input hover:bg-muted border",
                  )}
                >
                  Take over
                </button>
              ) : null}
            </header>

            <div
              ref={thread}
              tabIndex={0}
              role="region"
              aria-label={`Chat with ${chat.name}`}
              className="no-bar min-h-0 flex-1 overflow-y-auto rounded-lg px-3 -outline-offset-2 md:px-5"
            >
              <div key={chat.id} className="flex flex-col gap-3 py-3">
                <span className="shadow-lift text-2xs mx-auto rounded-full px-2.5 py-1 font-medium">
                  Today
                </span>
                {items.map((item, i) => (
                  <Item
                    key={i}
                    item={item}
                    className={i >= chat.start ? "arrive" : undefined}
                  />
                ))}
                {mine.map((text, i) => (
                  <Message
                    key={`mine-${i}`}
                    by="team"
                    time="now"
                    className="arrive"
                  >
                    {text}
                  </Message>
                ))}
                {isTyping && isPlaying ? <Typing name={AI} /> : null}
              </div>
            </div>

            <Composer
              chat={chat}
              handler={handler}
              draft={draft}
              field={field}
              onDraft={(text) => {
                setIsTouring(false);
                setDraft(text);
              }}
              onSend={send}
            />
          </div>
          <Details chat={chat} />
        </div>
      </div>

      <div className="text-on-ground mt-4 flex min-h-8 items-center justify-between gap-4 text-sm">
        <p>Sample data. Open any chat, or write a reply.</p>
        {isMoving && !isStill ? (
          <button
            type="button"
            onClick={() => setIsPaused(!isPaused)}
            className="flex h-8 items-center gap-1.5 font-medium"
          >
            <Icon
              name={isPaused ? "solar:play-bold" : "solar:pause-bold"}
              className="size-3.5"
            />
            {isPaused ? "Play" : "Pause"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Handler({ handler }: { handler: THandler }) {
  const { icon, label, tone } = HANDLER[handler];
  return (
    <span
      className={clsx(
        "text-2xs flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 font-medium",
        tone,
      )}
    >
      <Icon name={icon} className="size-3" />
      {label}
    </span>
  );
}

/** The app's rail, for the look of it: nothing on it can be pressed. */
function Rail() {
  const icons = [
    "tabler:brand-whatsapp",
    "tabler:brand-instagram",
    "tabler:brand-tiktok",
    "solar:letter-linear",
    "solar:bag-4-linear",
  ];
  const pages = [
    "solar:users-group-two-rounded-linear",
    "solar:hand-money-linear",
    "solar:check-circle-linear",
    "solar:routing-2-linear",
    "solar:chart-2-linear",
    "solar:sparkles-linear",
  ];
  return (
    <div
      aria-hidden
      className="hidden w-14 shrink-0 flex-col items-center gap-1 pt-1.5 pr-2 lg:flex"
    >
      <span className="bg-brand text-brand-foreground mb-2 grid size-8 place-items-center rounded-[0.5625rem]">
        <BrandMark size={20} />
      </span>
      <span className="bg-background shadow-lift grid size-9 place-items-center rounded-[0.625rem]">
        <Icon name="solar:inbox-bold" />
      </span>
      {icons.map((name) => (
        <span key={name} className="grid size-9 place-items-center">
          <Icon name={name} />
        </span>
      ))}
      <span className="bg-input my-1.5 h-px w-4" />
      {pages.map((name) => (
        <span key={name} className="grid size-9 place-items-center">
          <Icon name={name} />
        </span>
      ))}
      <span className="mt-auto mb-1">
        <Person name="Maya Putri" size={28} />
      </span>
    </div>
  );
}

function Row({
  chat,
  isOpen,
  isNew,
  isTaken,
  items,
  reply,
  onOpen,
}: {
  chat: TChat;
  isOpen: boolean;
  isNew: boolean;
  isTaken: boolean;
  items: TItem[];
  reply: string | undefined;
  onOpen: () => void;
}) {
  // One that was not opened yet shows how it stands, not how it began.
  const said = [...(isNew && !chat.unread ? chat.items : items)]
    .reverse()
    .find((item) => "time" in item);
  const text =
    reply ??
    (said && "as" in said && said.as
      ? said.as === "voice"
        ? "Voice message"
        : "Location"
      : said?.text);
  const isOurs = !!reply || said?.by !== "them";
  const unread = isNew ? (chat.unread ?? 0) : 0;
  const isEscalated = handlerOf(chat, items, isTaken) === "escalated";
  return (
    <li className="shrink-0">
      <button
        type="button"
        onClick={onOpen}
        aria-current={isOpen ? "true" : undefined}
        className={clsx(
          "grid w-[4.75rem] justify-items-center gap-1.5 rounded-xl px-1 py-2 text-left -outline-offset-2 transition-colors duration-150 md:w-full md:grid-cols-[2.75rem_minmax(0,1fr)_auto] md:items-center md:justify-items-stretch md:gap-x-3 md:px-2.5",
          isOpen
            ? "bg-background shadow-lift dark:bg-hover"
            : "hover:bg-hover/60",
        )}
      >
        <Person
          name={chat.name}
          channel={chat.channel}
          ring={isOpen ? "bg-background dark:bg-hover" : "bg-rail"}
        />
        <span className="w-full min-w-0 text-center md:text-left">
          <span
            className={clsx(
              "block truncate text-xs leading-4 md:text-[0.875rem] md:leading-5",
              unread ? "font-semibold" : "font-medium",
            )}
          >
            <span className="md:hidden">{chat.name.split(/[ _]/)[0]}</span>
            <span className="hidden md:inline">{chat.name}</span>
          </span>
          <span className="text-muted-foreground hidden truncate text-[0.8125rem] leading-5 md:block">
            {isOurs ? (said?.by === "ai" && !reply ? "AI: " : "You: ") : null}
            {text}
          </span>
        </span>
        <span className="hidden flex-col items-end gap-0.5 md:flex">
          <span
            className={clsx(
              "text-xs leading-5 whitespace-nowrap tabular-nums",
              unread ? "text-brand-text font-medium" : "text-subtle-foreground",
            )}
          >
            {isOpen ? "now" : chat.time}
          </span>
          <span className="flex h-5 items-center">
            {unread ? (
              <span className="bg-brand text-brand-foreground text-2xs grid h-4.5 min-w-4.5 place-items-center rounded-full px-1.5 leading-none font-semibold">
                {unread}
                <span className="sr-only"> unread</span>
              </span>
            ) : isEscalated ? (
              <Icon
                name="solar:danger-circle-bold"
                className="text-destructive size-4"
              />
            ) : null}
          </span>
        </span>
      </button>
    </li>
  );
}

function Item({ item, className }: { item: TItem; className?: string }) {
  if (item.by === "subject")
    return (
      <p className={clsx("text-center text-xs font-semibold", className)}>
        {item.text}
      </p>
    );
  if (item.by === "taken")
    return (
      <p
        className={clsx("text-muted-foreground text-center text-xs", className)}
      >
        {item.text}
      </p>
    );
  if (item.by === "handover")
    return (
      <div className={clsx("mx-auto max-w-md px-4 text-center", className)}>
        <p className="text-destructive flex items-center justify-center gap-1.5 text-xs font-semibold">
          <Icon name="solar:danger-circle-bold" className="size-3.5" />
          The AI handed this over
        </p>
        <p className="text-muted-foreground mt-0.5 text-xs text-balance">
          {item.text}
        </p>
      </div>
    );
  return (
    <Message
      by={item.by}
      name={AI}
      time={item.time}
      source={item.source}
      quote={item.quote}
      className={className}
    >
      {item.as === "voice" ? (
        <Voice length={item.text} />
      ) : item.as === "place" ? (
        <Place text={item.text} />
      ) : (
        item.text
      )}
    </Message>
  );
}

const WAVE = [
  4, 7, 12, 9, 15, 18, 11, 6, 9, 16, 20, 14, 8, 5, 10, 17, 13, 7, 11, 19, 15, 9,
  6, 12, 8, 5,
];

function Voice({ length }: { length: string }) {
  return (
    <span className="flex items-center gap-2.5 py-1">
      <Icon name="solar:play-bold" className="size-4" />
      <span className="flex h-5 items-center gap-0.5">
        {WAVE.map((height, i) => (
          <span
            key={i}
            className="bg-foreground/45 w-0.5 rounded-full"
            style={{ height }}
          />
        ))}
      </span>
      <span className="text-muted-foreground text-xs tabular-nums">
        <span className="sr-only">Voice message, </span>
        {length}
      </span>
    </span>
  );
}

function Place({ text }: { text: string }) {
  const [name, address] = text.split("|");
  return (
    <span className="flex items-center gap-2.5 py-0.5">
      <span className="bg-foreground/[0.06] grid size-9 place-items-center rounded-lg">
        <Icon name="solar:map-point-linear" className="size-4.5" />
      </span>
      <span className="leading-tight">
        <span className="block text-[0.8125rem] font-medium">{name}</span>
        <span className="text-muted-foreground text-xs">{address}</span>
      </span>
    </span>
  );
}

function Composer({
  chat,
  handler,
  draft,
  field,
  onDraft,
  onSend,
}: {
  chat: TChat;
  handler: THandler;
  draft: string;
  field: React.RefObject<HTMLInputElement | null>;
  onDraft: (text: string) => void;
  onSend: (event: React.FormEvent) => void;
}) {
  const isAi = handler === "ai";
  const label = isAi ? "Write to take over" : "Write a reply";
  if (chat.closed)
    return (
      <p className="bg-muted text-muted-foreground m-3 flex items-center gap-2.5 rounded-xl px-3 py-3 text-xs md:mx-4 md:mb-4">
        <Icon
          name="solar:lock-keyhole-minimalistic-linear"
          className="size-4"
        />
        {chat.closed}
      </p>
    );
  return (
    <form
      onSubmit={onSend}
      className="writes bg-card shadow-float m-3 mt-1 rounded-2xl p-2 md:mx-4 md:mb-4"
    >
      <input
        ref={field}
        value={draft}
        onChange={(event) => onDraft(event.target.value)}
        maxLength={240}
        placeholder={label}
        aria-label={label}
        className="placeholder:text-subtle-foreground h-8 w-full rounded-lg bg-transparent px-2 text-base md:text-[0.875rem]"
      />
      <div className="mt-1 flex items-center gap-2 pl-2 text-xs">
        <span
          className={clsx(
            "mr-auto flex items-center gap-1.5 font-medium",
            isAi ? "text-brand-text" : "text-muted-foreground",
          )}
        >
          <Icon name="solar:sparkles-linear" className="size-4" />
          AI replies {isAi ? "on" : "off"}
        </span>
        <button
          type="submit"
          aria-label="Send"
          className="bg-foreground text-background grid size-8 place-items-center rounded-full"
        >
          <Icon name="solar:arrow-up-linear" className="size-4" />
        </button>
      </div>
    </form>
  );
}

/** Who they are, and what they bought. */
function Details({ chat }: { chat: TChat }) {
  return (
    <aside
      aria-label={`About ${chat.name}`}
      className="hidden w-60 shrink-0 overflow-hidden border-l text-[0.8125rem] xl:block"
    >
      <div className="flex flex-col items-center gap-2 border-b px-4 py-6 text-center">
        <Person name={chat.name} size={64} />
        <p className="max-w-full truncate font-semibold">{chat.name}</p>
      </div>
      <dl className="grid grid-cols-[4rem_1fr] gap-y-2 border-b p-4">
        <dt className="text-muted-foreground">Stage</dt>
        <dd className="flex items-center gap-1.5">
          <span
            className={clsx(
              "size-1.5 rounded-full",
              chat.stage === "New lead" ? "bg-info" : "bg-success",
            )}
          />
          {chat.stage}
        </dd>
        <dt className="text-muted-foreground">Tags</dt>
        <dd className="flex flex-wrap gap-1">
          {chat.tags.length === 0
            ? "None"
            : chat.tags.map((tag) => (
                <span key={tag} className="rounded-md border px-1.5 text-xs">
                  {tag}
                </span>
              ))}
        </dd>
      </dl>
      {chat.orders ? (
        <div className="p-4">
          <p className="text-muted-foreground">Orders</p>
          <ul className="mt-2 flex flex-col gap-3">
            {chat.orders.map((order) => (
              <li key={order.number}>
                <p className="flex justify-between font-medium tabular-nums">
                  {order.number}
                  <span className="text-muted-foreground font-normal">
                    {order.status}
                  </span>
                </p>
                <p className="text-muted-foreground text-xs">{order.item}</p>
                <p className="text-xs tabular-nums">{order.total}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </aside>
  );
}
