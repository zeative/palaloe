"use client";

import { playSound } from "@/components/notifications/audio";
import {
  type TConnectionView,
  type TCrmChannel,
  viaPhoneId,
} from "@palaloe/contracts";
import { useEffect, useRef, useState } from "react";
import { WhoPicksUp } from "@/components/calls/who-picks-up";
import { DisconnectConnection } from "@/components/connections/connection-form";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { said, t, tx } from "@/i18n";
import { useChannels, useSetTakes } from "@/services/channels";
import {
  dropLink,
  useConnectionActions,
  useLink,
} from "@/services/connections";
import { cn } from "@/utils/classname";

const Said = ({ children }: { children: React.ReactNode }) => (
  <span className="text-foreground font-medium">{children}</span>
);
const theirs = (text: string) => <Said>{text}</Said>;

/**
 * A number on the phone in your hand: scan, and it is in. Next to the code, how
 * to get to the scanner, which is what people look for.
 */
export function LinkNumber({ onLinked }: { onLinked: (id: string) => void }) {
  const [phone, setPhone] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      {/* Its own piece, so another way starts another link. */}
      <Waiting
        key={phone ?? "qr"}
        phone={phone}
        hidden={typing}
        onLinked={onLinked}
      />
      {typing ? (
        <TypeNumber
          onBack={() => setTyping(false)}
          onNumber={(value) => {
            setPhone(value);
            setTyping(false);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => (phone ? setPhone(null) : setTyping(true))}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 mx-auto w-fit rounded-sm text-xs font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
        >
          {phone ? t("Scan a QR code instead") : t("Can't scan? Use a code")}
        </button>
      )}
      <p className="text-subtle-foreground border-t pt-4 text-xs text-pretty">
        {t(
          "Not Meta's official way: WhatsApp can block a number that writes to many strangers.",
        )}
      </p>
    </div>
  );
}

function Waiting({
  phone,
  hidden,
  onLinked,
}: {
  phone: string | null;
  hidden: boolean;
  onLinked: (id: string) => void;
}) {
  const { link, error, isStarting, again } = useLink(phone);
  const id = link?.id;
  const connection = link?.connection;

  // Said once: what it opens draws this again before it is gone.
  const told = useRef(false);
  useEffect(() => {
    if (!connection || told.current) return;
    told.current = true;
    playSound("connected");
    onLinked(connection);
  }, [connection, onLinked]);
  // Closed before the phone said yes: that code must open nothing any more.
  useEffect(() => {
    if (!id || connection) return;
    return () => void dropLink(id);
  }, [id, connection]);

  if (hidden) return null;
  return (
    <div className="flex flex-col gap-5">
      <div className="texture-dots border-input grid min-h-64 place-items-center rounded-2xl border border-dashed p-6">
        {error ? (
          <div className="flex flex-col items-center gap-3 text-center text-sm">
            <span className="flex items-center gap-1.5">
              <StatusGlyph shape="failed" />
              {error.message}
            </span>
            <Button
              variant="outline"
              size="sm"
              isLoading={isStarting}
              onClick={again}
            >
              {t("Try again")}
            </Button>
          </div>
        ) : connection ? (
          <StatusGlyph shape="done" className="size-10" />
        ) : link?.code ? (
          <p
            className="font-display text-foreground text-[2.25rem] leading-none font-bold tracking-[0.06em] tabular-nums"
            aria-label={t("Code {code}", { code: link.code })}
          >
            {link.code}
          </p>
        ) : link?.qr ? (
          // A data URL, redrawn every half minute: nothing to optimise.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={link.qr}
            alt={t("QR code to scan with WhatsApp")}
            width={208}
            height={208}
            className="shadow-elevated size-52 rounded-xl bg-white p-1.5 [image-rendering:pixelated]"
          />
        ) : (
          <Spinner className="text-subtle-foreground size-5" />
        )}
      </div>
      <ol className="text-muted-foreground flex flex-col gap-2 text-sm">
        {[
          tx("Open <b>WhatsApp</b> on your phone", { b: theirs }),
          tx(
            "Go to <b>Settings</b>, or the <b>⋮</b> menu, then <b>Linked devices</b>",
            { b: theirs },
          ),
          phone
            ? tx(
                "Tap <b>Link a device</b>, then <b>Link with phone number instead</b>, and type the code",
                { b: theirs },
              )
            : tx("Tap <b>Link a device</b> and point it here", { b: theirs }),
        ].map((line, i) => (
          <li key={i} className="flex gap-3">
            <span
              className="text-subtle-foreground w-3 shrink-0 text-right tabular-nums"
              aria-hidden
            >
              {i + 1}
            </span>
            <span>{line}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TypeNumber({
  onBack,
  onNumber,
}: {
  onBack: () => void;
  onNumber: (phone: string) => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const digits = value.replace(/\D/g, "");
        if (!/^[1-9]\d{7,14}$/.test(digits))
          setError(t("With its country code, such as +62 812 3456 7890"));
        else onNumber(digits);
      }}
    >
      <Field
        id="link-phone"
        label={t("The number on that phone")}
        error={error}
      >
        <Input
          id="link-phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="+62 812 3456 7890"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(undefined);
          }}
          aria-invalid={error ? true : undefined}
          autoFocus
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          {t("Get a code")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          {t("Back")}
        </Button>
      </div>
    </form>
  );
}

/** One that is linked: how it is doing, and the two things to do with it. */
export function LinkedNumber({
  connection,
  onLinkAgain,
  onGone,
}: {
  connection: TConnectionView;
  onLinkAgain: () => void;
  onGone: () => void;
}) {
  const { disconnect } = useConnectionActions();
  const [asking, setAsking] = useState(false);
  const phone = connection.id.split(":")[1] ?? "";
  const { data: channels } = useChannels();
  const channel = channels?.find(
    ({ externalChannelId }) => externalChannelId === viaPhoneId(phone),
  );
  return (
    <div className="flex flex-col gap-5 text-sm">
      <div
        className={cn(
          "flex items-start gap-2",
          connection.problem && "text-destructive",
        )}
      >
        <StatusGlyph
          shape={connection.problem ? "failed" : "done"}
          className="mt-0.5"
        />
        <span className="min-w-0">
          {connection.problem
            ? said(connection.problem)
            : t("Linked as +{phone}", { phone })}
        </span>
      </div>
      {connection.problem ? null : (
        <p className="text-muted-foreground flex items-start gap-2 text-xs">
          <Icon
            icon="solar:info-circle-linear"
            className="mt-px size-3.5 shrink-0"
            aria-hidden
          />
          {t(
            "Open WhatsApp on the phone at least every two weeks, or it signs this out.",
          )}
        </p>
      )}
      {channel ? (
        <TakesSwitch
          channel={channel}
          takes="groups"
          icon="solar:users-group-rounded-linear"
        >
          {t("Group chats")}
        </TakesSwitch>
      ) : null}
      {channel ? <WhoPicksUp channel={channel} /> : null}
      <div className="flex items-center gap-2">
        <Button
          variant={connection.problem ? "default" : "outline"}
          size="sm"
          onClick={onLinkAgain}
        >
          {t("Link again")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive ml-auto"
          onClick={() => setAsking(true)}
        >
          {t("Disconnect")}
        </Button>
      </div>
      <DisconnectConnection
        connection={asking ? connection : null}
        onClose={() => setAsking(false)}
        onDone={onGone}
        disconnect={disconnect}
      />
    </div>
  );
}

/** Whether something else than people's messages to it comes in as well. */
export function TakesSwitch({
  channel,
  takes,
  icon,
  children,
}: {
  channel: TCrmChannel;
  takes: "groups" | "automatic";
  icon: string;
  children: string;
}) {
  const set = useSetTakes();
  return (
    <label className="border-input/70 flex h-12 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 text-sm font-medium">
      <Icon
        icon={icon}
        className="text-muted-foreground size-4.5 shrink-0"
        aria-hidden
      />
      <span className="flex-1">{children}</span>
      <Switch
        // What was just chosen, until the list says the same.
        checked={set.isPending ? set.variables[takes] === true : channel[takes]}
        onCheckedChange={(on) => set.mutate({ id: channel.id, [takes]: on })}
      />
    </label>
  );
}
