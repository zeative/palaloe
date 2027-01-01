"use client";

import {
  CONNECTION_FIELDS,
  type TConnection,
  type TConnectionField,
  type TConnectionQuestion,
  type TConnectionView,
  hasAccounts,
} from "@palaloe/contracts";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useNow } from "@/hooks/use-now";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field } from "@/components/field";
import { OutLink } from "@/components/out-link";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Segmented } from "@/components/ui/segmented";
import {
  CONNECTION_GUIDE,
  type TFieldGuide,
  answeredBy,
} from "@/constants/connections";
import { inWords, said, t } from "@/i18n";
import { useConnectionActions } from "@/services/connections";
import type { TApiError } from "@/utils/api";
import { formatDate } from "@/utils/format";

const SOON = 14 * 24 * 60 * 60 * 1000;

/** Asked only when the service says it has to be. */
const ON_REQUEST = [
  "phoneNumberId",
  "pin",
  "instagramId",
  "pageId",
  "instagramAppSecret",
];
/** Where a mailbox is, which its address mostly tells. */
const SERVERS = ["imap", "smtp", "user"];

/**
 * The keys of one service. Each field links to the page its value is on; what
 * is filled in is checked with the service before it is kept.
 */
export function ConnectionForm({
  connection,
  like,
  onConnected,
}: {
  /** What there is; `blank(service)` to add one. */
  connection: TConnectionView;
  /** Accounts of the same service, whose app this one may be on too. */
  like?: TConnectionView[];
  /** With its id, new or not. */
  onConnected?: (id: string) => void;
}) {
  const { service: id } = connection;
  const guide = CONNECTION_GUIDE()[id];
  const guides = guide.fields as Record<string, TFieldGuide>;
  const rules = CONNECTION_FIELDS[id] as Record<string, TConnectionField>;
  const uid = useId();
  const { connect, disconnect } = useConnectionActions();
  const now = useNow();
  const isNew = connection.source === null;
  /** The account whose keys this one goes by, once someone says so. */
  const [sameAs, setSameAs] = useState<string | null>(null);

  const [presetId, setPresetId] = useState(
    () =>
      (
        guide.presets?.find((one) => one.matches(connection.values)) ??
        guide.presets?.[0]
      )?.id,
  );
  const preset = guide.presets?.find((one) => one.id === presetId);
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...(id === "shopee" ? { environment: "live" } : {}),
    ...(connection.on ? {} : preset?.values),
    ...connection.values,
  }));
  const [ask, setAsk] = useState<TConnectionQuestion | null>(null);
  const [asking, setAsking] = useState(false);
  // Once it works there is nothing to read here: the keys fold away.
  const [open, setOpen] = useState(!connection.on);

  const answered = answeredBy(id, preset);
  const failure = connect.error as TApiError | null;
  const showsServers =
    id !== "mailbox" ||
    (preset?.id === "other" &&
      (!!connection.values.imap ||
        !!failure?.errors.some(({ field }) => SERVERS.includes(field))));
  const names = (preset?.asks ?? Object.keys(guides)).filter(
    (name) =>
      !answered.includes(name) &&
      // Taken from the other account: only what is this one's own is left.
      (!sameAs || name === "accessToken" || ON_REQUEST.includes(name)) &&
      (!sameAs || id === "instagram" || ON_REQUEST.includes(name)) &&
      // Or there is one, that may have to be another.
      (!ON_REQUEST.includes(name) ||
        ask?.field === name ||
        !!connection.hints[name]) &&
      // Found by the address, unless it said they were not.
      (!SERVERS.includes(name) || showsServers),
  );
  const fieldGuide = (name: string): TFieldGuide => ({
    ...guides[name],
    ...preset?.fields[name],
  });

  const errorOn = (name: string) =>
    failure?.errors.find((error) => error.field === name)?.message;
  const elsewhere =
    failure && !names.some((name) => errorOn(name)) ? failure.message : null;

  const change = (name: string, value: string) => {
    setValues((before) => ({ ...before, [name]: value }));
    // The question was about what was filled in before.
    if (!ON_REQUEST.includes(name)) setAsk(null);
  };
  const touched = Object.entries(values).some(([name, value]) =>
    rules[name]?.secret
      ? value.trim() !== ""
      : value.trim() !== (connection.values[name] ?? ""),
  );

  // Only worth saying once it is near.
  const left = connection.expiresAt
    ? new Date(connection.expiresAt).getTime() - now
    : Infinity;
  const ends =
    connection.expiresAt && left < SOON
      ? left < 0
        ? t("The token ended on {day}", {
            day: formatDate(connection.expiresAt),
          })
        : t("The token ends on {day}", {
            day: formatDate(connection.expiresAt),
          })
      : null;

  const state =
    (connection.problem && said(connection.problem)) ??
    (connection.source === "server"
      ? t("Connected with the keys on the server")
      : // An account's name is over all of this already.
        connection.on && !hasAccounts(id)
        ? (connection.name ?? t("Connected"))
        : null);

  const send = (from = sameAs) =>
    connect.mutate(
      {
        service: id,
        // What is left empty is taken from that one, not cleared.
        values: from
          ? Object.fromEntries(
              Object.entries(values).filter(([, value]) => value.trim()),
            )
          : values,
        ...(isNew ? (from ? { like: from } : {}) : { account: connection.id }),
      },
      {
        // What is wrong is told at a field, so the fields have to be there.
        onError: () => setOpen(true),
        onSuccess: ({ connections, ask: question, id: made }) => {
          setAsk(question);
          if (question) {
            const [first] = question.options;
            setValues((before) => ({
              ...before,
              [question.field]: first?.value ?? "",
            }));
            setOpen(true);
            return;
          }
          const now = connections.entries.find((entry) => entry.id === made);
          // The secrets are gone from this page, as they are from everywhere.
          setValues({ ...(now?.values ?? {}) });
          setOpen(false);
          toast.success(t("{name} connected", { name: guide.label }), {
            description: now?.name ?? undefined,
          });
          if (made) onConnected?.(made);
        },
      },
    );

  return (
    <>
      <form
        noValidate
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
        className="flex flex-col gap-4"
      >
        {state || ends ? (
          <p className="flex items-start gap-2 text-sm">
            {connection.problem ? (
              <StatusGlyph shape="failed" className="mt-0.5" />
            ) : null}
            <span className="min-w-0">
              {state}
              {ends ? <span className="text-warning block">{ends}</span> : null}
            </span>
          </p>
        ) : null}
        {isNew && !ask && like && like.length > 0 ? (
          <div className="bg-muted/60 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2.5 text-sm">
            <span className="min-w-0 flex-1 basis-40">
              {t("On the same app as")}
            </span>
            {like.map((one) => (
              <Button
                key={one.id}
                type="button"
                variant="outline"
                size="xs"
                disabled={connect.isPending}
                onClick={() => {
                  setSameAs(one.id);
                  // Instagram still wants a token of the account's own.
                  if (id === "whatsapp") send(one.id);
                }}
              >
                {one.name ?? guide.label}
              </Button>
            ))}
          </div>
        ) : null}
        {open && guide.presets ? (
          <Segmented
            wide
            label={t("Which service")}
            value={presetId ?? ""}
            onChange={(next) => {
              const picked = guide.presets?.find((one) => one.id === next);
              setPresetId(next);
              connect.reset();
              if (!picked) return;
              // Another service: nothing that was filled in belongs to it.
              setValues(
                picked.matches(connection.values)
                  ? { ...connection.values }
                  : id === "mailbox"
                    ? // The same address, reached another way.
                      {
                        via: "",
                        address: values.address ?? "",
                        name: values.name ?? "",
                        ...picked.values,
                      }
                    : { ...picked.values },
              );
            }}
            options={guide.presets.map((one) => ({
              value: one.id,
              label: one.label,
            }))}
          />
        ) : null}
        {(open ? names : []).map((name) => {
          const about = fieldGuide(name);
          const rule = rules[name];
          const inputId = `${uid}-${name}`;
          const url =
            typeof about.url === "function" ? about.url(values) : about.url;
          const hint = connection.hints[name];
          const error = errorOn(name);
          const isQuestion = ask?.field === name && ask.options.length > 0;
          return (
            <Field
              key={name}
              id={inputId}
              label={about.label}
              optional={
                rule.optional && !ON_REQUEST.includes(name) && !about.needed
              }
              error={error}
              hint={about.hint}
              action={
                about.where && url ? (
                  <OutLink href={url}>{about.where}</OutLink>
                ) : null
              }
            >
              {about.options ? (
                <Segmented
                  label={about.label}
                  value={values[name] ?? about.options[0].value}
                  onChange={(value) => change(name, value)}
                  options={about.options}
                />
              ) : isQuestion ? (
                <RadioGroup
                  aria-label={about.label}
                  value={values[name]}
                  onValueChange={(value) => change(name, value)}
                >
                  {ask.options.map((option) => (
                    <label
                      key={option.value}
                      className="border-input has-data-[state=checked]:border-foreground flex min-h-10 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm"
                    >
                      <RadioGroupItem value={option.value} />
                      <span className="min-w-0 truncate tabular-nums">
                        {option.label}
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              ) : (
                <Input
                  id={inputId}
                  type={rule.secret ? "password" : "text"}
                  value={values[name] ?? ""}
                  onChange={(event) => change(name, event.target.value)}
                  placeholder={
                    hint
                      ? `••••••••${hint}`
                      : (about.placeholder ??
                        (rule.secret ? t("Paste it here") : undefined))
                  }
                  inputMode={about.inputMode}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${inputId}-error` : undefined}
                  autoComplete="off"
                  spellCheck={false}
                  data-1p-ignore
                  data-lpignore="true"
                  autoFocus={ask?.field === name}
                />
              )}
            </Field>
          );
        })}
        {elsewhere ? (
          <p
            role="alert"
            className="text-destructive flex items-start gap-1.5 text-sm"
          >
            <StatusGlyph shape="failed" className="mt-0.5" />
            {elsewhere}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {/* Keyed: a button that turned into the submit one mid-click would
              send the form it was only meant to open. */}
          {open ? (
            <Button
              key="send"
              type="submit"
              size="sm"
              isLoading={connect.isPending}
            >
              {!connection.on
                ? t("Connect")
                : touched
                  ? t("Save")
                  : t("Check again")}
            </Button>
          ) : (
            <Button
              key="open"
              type="button"
              variant="outline"
              size="sm"
              disabled={connect.isPending}
              onClick={() => setOpen(true)}
            >
              {t("Change the keys")}
            </Button>
          )}
          {/* Checking keeps what was checked, and the server's stay there. */}
          {open || connection.source === "server" ? null : (
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              isLoading={connect.isPending}
            >
              {t("Check again")}
            </Button>
          )}
          {connection.source === "app" ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive ml-auto"
              onClick={() => setAsking(true)}
            >
              {t("Disconnect")}
            </Button>
          ) : null}
        </div>
      </form>
      <DisconnectConnection
        connection={asking ? connection : null}
        onClose={() => setAsking(false)}
        onDone={() => {
          setValues({ ...preset?.values });
          setOpen(true);
        }}
        disconnect={disconnect}
      />
    </>
  );
}

/** In the middle of a sentence. */
const NAMED = inWords((): Record<TConnection, string> => ({
  whatsapp: "WhatsApp",
  "whatsapp-web": "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  threads: "Threads",
  discord: "Discord",
  tiktok: "TikTok",
  shopee: "Shopee",
  "tiktok-shop": "TikTok Shop",
  store: t("your store"),
  storage: t("the bucket"),
  email: t("email"),
  mailbox: t("the mailbox"),
}));

const WHAT_ENDS = inWords((): Record<TConnection, string> => ({
  whatsapp: t("New messages stop coming in. The old ones stay."),
  "whatsapp-web": t("New messages stop coming in. The old ones stay."),
  instagram: t("New messages stop coming in. The old ones stay."),
  facebook: t("New messages and comments stop coming in. The old ones stay."),
  threads: t("New replies stop coming in. The old ones stay."),
  discord: t("New messages stop coming in. The old ones stay."),
  tiktok: t("New messages and comments stop coming in. The old ones stay."),
  shopee: t("Its shops stop getting new chats."),
  "tiktok-shop": t("Its shops stop getting new chats."),
  store: t("The AI can no longer look up products and orders."),
  storage: t(
    "New files are kept on this server. The ones in the bucket stay there.",
  ),
  email: t("Nobody can reset their password by email."),
  mailbox: t("New mail stops coming in. The old ones stay."),
}));

export function DisconnectConnection({
  connection,
  onClose,
  onDone,
  disconnect,
}: {
  connection: TConnectionView | null;
  onClose: () => void;
  onDone?: () => void;
  disconnect: ReturnType<typeof useConnectionActions>["disconnect"];
}) {
  // Kept while the dialog fades out, so its words do not go first.
  const [shown, setShown] = useState(connection);
  if (connection && connection !== shown) setShown(connection);
  const name = shown
    ? ((hasAccounts(shown.service) ? shown.name : null) ??
      NAMED()[shown.service])
    : "";
  return (
    <ConfirmDialog
      open={connection !== null}
      onOpenChange={(open) => !open && !disconnect.isPending && onClose()}
      title={t("Disconnect {name}?", { name })}
      description={shown ? WHAT_ENDS()[shown.service] : ""}
      confirmLabel={t("Disconnect")}
      confirmVariant="destructive"
      isConfirming={disconnect.isPending}
      onConfirm={async () => {
        if (!connection) return;
        try {
          await disconnect.mutateAsync(connection.id);
          onDone?.();
          onClose();
        } catch (error) {
          toast.error((error as TApiError).message);
        }
      }}
    />
  );
}
