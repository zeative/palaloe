"use client";

import {
  type TCrmContact,
  type TNative,
  type TNativeType,
  type TPage,
  type TPlace,
  apiUrl,
  formatWhatsappNumber,
  isViaPhone,
  nativeSchema,
  normalizeWhatsappNumber,
  placeIn,
} from "@palaloe/contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useSettled } from "@/hooks/use-settled";
import { inWords, t } from "@/i18n";
import type { TChat } from "@/services/inbox";
import { type TApiError, getParams, request } from "@/utils/api";
import { ContactAvatar } from "./contact-avatar";

/** What WhatsApp has of its own to send, and how each is offered. */
export const NATIVE = inWords(
  (): Record<TNativeType, { label: string; icon: string }> => ({
    contact: { label: t("Contact"), icon: "solar:user-rounded-linear" },
    location: { label: t("Location"), icon: "solar:map-point-linear" },
    poll: { label: t("Poll"), icon: "solar:chart-square-linear" },
    buttons: { label: t("Reply buttons"), icon: "solar:reply-linear" },
  }),
);

/** Which of them a chat takes. The API refuses the others. */
export function nativesOf({ platform, channel }: TChat): TNativeType[] {
  if (platform !== "WHATSAPP" || !channel) return [];
  // Polls are the app's own; buttons are Meta's.
  return isViaPhone(channel)
    ? ["contact", "location", "poll"]
    : ["contact", "location", "buttons"];
}

type TSend = (native: TNative, text: string) => void;

export function SendNative({
  type,
  text,
  onSend,
  onClose,
}: {
  type: TNativeType | null;
  /** What is in the reply box, for buttons to go under. */
  text: string;
  onSend: TSend;
  onClose: () => void;
}) {
  const send: TSend = (native, words) => {
    onSend(native, words);
    onClose();
  };
  return (
    <Dialog open={type !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        {type ? (
          <>
            <DialogHeader>
              <DialogTitle>{NATIVE()[type].label}</DialogTitle>
            </DialogHeader>
            {type === "contact" ? (
              <PickContacts onSend={send} />
            ) : type === "location" ? (
              <PickPlace onSend={send} />
            ) : type === "poll" ? (
              <MakePoll onSend={send} />
            ) : (
              <MakeButtons text={text} onSend={send} />
            )}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

// --- Contacts ------------------------------------------------------------------

type TPerson = { name: string; phone: string };
const MOST_PEOPLE = 5;

function PickContacts({ onSend }: { onSend: TSend }) {
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<TPerson[]>([]);
  const term = useSettled(search.trim());
  const { data, isPlaceholderData } = useQuery({
    queryKey: ["contacts", "to-send", term],
    queryFn: () =>
      request<TPage<TCrmContact>>(
        "get",
        `${apiUrl.crm.contacts}?${getParams({
          rows: 20,
          filters: { category: "WHATSAPP" },
          ...(term ? { searchFilters: { name: term } } : {}),
        })}`,
      ),
    placeholderData: (previous) => previous,
  });
  const people = (data?.entries ?? []).filter(({ noWhatsapp }) => noWhatsapp);
  // A number nobody saved can be sent just as well.
  const typed = normalizeWhatsappNumber(search);
  const isNumber = /^[\d\s()+-]{8,}$/.test(search.trim()) && typed.length >= 9;

  const toggle = (person: TPerson) =>
    setPicked((now) =>
      now.some(({ phone }) => phone === person.phone)
        ? now.filter(({ phone }) => phone !== person.phone)
        : [...now, person].slice(-MOST_PEOPLE),
    );

  return (
    <>
      <Input
        autoFocus
        value={search}
        placeholder={t("Name or number")}
        aria-label={t("Search contacts")}
        onChange={(event) => setSearch(event.target.value)}
      />
      <ul
        className="custom-scrollbar -mx-2 h-64 overflow-y-auto"
        aria-busy={isPlaceholderData}
      >
        {!data
          ? [0, 1, 2, 3].map((i) => (
              <li key={i} className="flex items-center gap-3 px-2 py-2">
                <Skeleton className="size-9 rounded-full" />
                <Skeleton className="h-4 w-32" />
              </li>
            ))
          : people.map((contact) => {
              const person = {
                name: contact.name,
                phone: contact.noWhatsapp as string,
              };
              return (
                <Person
                  key={contact.id}
                  person={person}
                  picture={contact.avatarUrl}
                  picked={picked.some(({ phone }) => phone === person.phone)}
                  onToggle={() => toggle(person)}
                />
              );
            })}
        {data && isNumber && !people.some((p) => p.noWhatsapp === typed) ? (
          <Person
            person={{ name: formatWhatsappNumber(typed), phone: typed }}
            picked={picked.some(({ phone }) => phone === typed)}
            onToggle={() =>
              toggle({ name: formatWhatsappNumber(typed), phone: typed })
            }
          />
        ) : null}
        {data && people.length === 0 && !isNumber ? (
          <li className="text-muted-foreground px-2 py-8 text-center text-sm">
            {t("Nobody by that name")}
          </li>
        ) : null}
      </ul>
      <DialogFooter>
        <Button
          disabled={picked.length === 0}
          onClick={() => onSend({ type: "contact", people: picked }, "")}
        >
          {picked.length > 1
            ? t("Send {n} contacts", { n: picked.length })
            : t("Send")}
        </Button>
      </DialogFooter>
    </>
  );
}

function Person({
  person: { name, phone },
  picture,
  picked,
  onToggle,
}: {
  person: TPerson;
  picture?: string | null;
  picked: boolean;
  onToggle: () => void;
}) {
  return (
    <li>
      <label className="hover:bg-accent/60 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2">
        <ContactAvatar name={name} src={picture} size={36} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{name}</span>
          <span className="text-muted-foreground truncate text-xs tabular-nums">
            {formatWhatsappNumber(phone)}
          </span>
        </span>
        <Checkbox checked={picked} onChange={onToggle} />
      </label>
    </li>
  );
}

// --- A place ------------------------------------------------------------------------

type TSentPlace = Extract<TNative, { type: "location" }>;

/** A shop sends the same address all day: the last ones are one press away. */
const useSentPlaces = create<{
  places: TSentPlace[];
  add: (place: TSentPlace) => void;
}>()(
  persist(
    (set) => ({
      places: [],
      add: (place) =>
        set(({ places }) => ({
          places: [
            place,
            ...places.filter(
              (one) =>
                one.latitude !== place.latitude ||
                one.longitude !== place.longitude,
            ),
          ].slice(0, 3),
        })),
    }),
    { name: "palaloe.sent-places" },
  ),
);

function PickPlace({ onSend }: { onSend: TSend }) {
  const { places, add } = useSentPlaces();
  const [link, setLink] = useState("");
  const [place, setPlace] = useState<TPlace | null>(null);
  const [name, setName] = useState("");

  const find = useMutation<TPlace, TApiError, string>({
    mutationFn: async (text) =>
      placeIn(text) ?? request("post", apiUrl.crm.places, { link: text }),
    onSuccess: (found) => {
      setPlace(found);
      setName((now) => now || (found.name ?? ""));
    },
  });
  const here = useMutation<TPlace, TApiError>({
    mutationFn: () =>
      new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(
          ({ coords: { latitude, longitude } }) =>
            resolve({ latitude, longitude, name: null }),
          () =>
            reject({
              message: t("Your browser didn't say where you are."),
              errors: [],
            }),
          { enableHighAccuracy: true, timeout: 15_000 },
        ),
      ),
    onSuccess: setPlace,
  });
  const error = find.error ?? here.error;

  const send = (one: TSentPlace) => {
    add(one);
    onSend(one, "");
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (place)
          send({
            type: "location",
            latitude: place.latitude,
            longitude: place.longitude,
            ...(name.trim() ? { name: name.trim() } : {}),
          });
      }}
    >
      {places.length > 0 && !place && !link ? (
        <ul className="-mx-2 flex flex-col">
          {places.map((one) => (
            <li key={`${one.latitude},${one.longitude}`}>
              <button
                type="button"
                onClick={() => send(one)}
                className="hover:bg-accent/60 focus-visible:ring-ring/50 flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm focus-visible:ring-2 focus-visible:outline-none"
              >
                <Icon
                  icon="solar:history-linear"
                  className="text-muted-foreground size-5 shrink-0"
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {one.name ??
                    `${one.latitude.toFixed(5)}, ${one.longitude.toFixed(5)}`}
                </span>
                <span className="text-muted-foreground text-xs">
                  {t("Send")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Field
        id="place-link"
        label={t("Google Maps link")}
        error={error?.message}
        action={
          "geolocation" in navigator ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground -mr-2"
              isLoading={here.isPending}
              onClick={() => here.mutate()}
            >
              {t("Where I am now")}
            </Button>
          ) : null
        }
      >
        <Input
          id="place-link"
          autoFocus
          value={link}
          placeholder="https://maps.app.goo.gl/…"
          onChange={(event) => {
            const text = event.target.value;
            setLink(text);
            setPlace(null);
            find.reset();
            if (placeIn(text) || /^https:\/\/\S+\/\S+$/.test(text.trim()))
              find.mutate(text.trim());
          }}
        />
      </Field>
      {place ? (
        <>
          <p className="text-muted-foreground flex items-center gap-2 text-xs tabular-nums">
            <Icon
              icon="solar:map-point-bold"
              className="text-destructive size-4"
              aria-hidden
            />
            {place.latitude.toFixed(5)}, {place.longitude.toFixed(5)}
          </p>
          <Field id="place-name" label={t("Name")} optional>
            <Input
              id="place-name"
              value={name}
              maxLength={120}
              placeholder={t("Kopi Senja, Bandung")}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
        </>
      ) : null}
      <DialogFooter>
        <Button type="submit" disabled={!place} isLoading={find.isPending}>
          {t("Send")}
        </Button>
      </DialogFooter>
    </form>
  );
}

// --- Questions -------------------------------------------------------------------------

/** One field more than are filled in, up to the most there can be. */
function Options({
  values,
  onChange,
  most,
  maxLength,
  placeholders,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  most: number;
  maxLength: number;
  placeholders: string[];
}) {
  const shown = [...values, ""].slice(0, most);
  return (
    <div className="flex flex-col gap-2">
      {shown.map((value, i) => (
        <Input
          key={i}
          value={value}
          maxLength={maxLength}
          placeholder={placeholders[i] ?? t("Another")}
          aria-label={t("Answer {n}", { n: i + 1 })}
          onChange={(event) => {
            const next = [...shown];
            next[i] = event.target.value;
            // Emptied ones close up, but not under the cursor.
            while (next.at(-1) === "") next.pop();
            onChange(next);
          }}
        />
      ))}
    </div>
  );
}

const problemOf = (native: unknown) => {
  const parsed = nativeSchema.safeParse(native);
  return parsed.success ? null : parsed.error.issues[0].message;
};

function MakePoll({ onSend }: { onSend: TSend }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>([]);
  const [isMultiple, setIsMultiple] = useState(false);
  const [tried, setTried] = useState(false);
  const poll = {
    type: "poll" as const,
    question,
    options: options.filter((option) => option.trim()),
    isMultiple,
  };
  const problem = problemOf(poll);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!problem) onSend(poll, "");
      }}
    >
      <Field id="poll-question" label={t("Question")}>
        <Input
          id="poll-question"
          autoFocus
          value={question}
          maxLength={255}
          placeholder={t("When do you want to pick it up?")}
          onChange={(event) => setQuestion(event.target.value)}
        />
      </Field>
      <Field
        label={t("Answers")}
        error={tried ? (problem ?? undefined) : undefined}
      >
        <Options
          values={options}
          onChange={setOptions}
          most={12}
          maxLength={100}
          placeholders={[t("This morning"), t("This afternoon")]}
        />
      </Field>
      <label className="flex cursor-pointer items-center justify-between text-sm font-medium">
        {t("More than one answer")}
        <Switch checked={isMultiple} onCheckedChange={setIsMultiple} />
      </label>
      <DialogFooter>
        <Button type="submit">{t("Send")}</Button>
      </DialogFooter>
    </form>
  );
}

function MakeButtons({ text, onSend }: { text: string; onSend: TSend }) {
  const [message, setMessage] = useState(text);
  const [options, setOptions] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const native = {
    type: "buttons" as const,
    options: options.filter((option) => option.trim()),
  };
  const problem = !message.trim()
    ? t("Write what the buttons answer")
    : native.options.length === 0
      ? t("Name at least one button")
      : problemOf(native);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!problem) onSend(native, message);
      }}
    >
      <Field id="buttons-text" label={t("Message")}>
        <Textarea
          id="buttons-text"
          autoFocus
          rows={3}
          value={message}
          maxLength={1024}
          placeholder={t("Shall we send it today?")}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Field>
      <Field
        label={t("Buttons")}
        error={tried ? (problem ?? undefined) : undefined}
      >
        <Options
          values={options}
          onChange={setOptions}
          most={3}
          maxLength={20}
          placeholders={[t("Yes, send it"), t("Later")]}
        />
      </Field>
      <DialogFooter>
        <Button type="submit">{t("Send")}</Button>
      </DialogFooter>
    </form>
  );
}
