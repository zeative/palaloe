"use client";

import {
  type TCrmEmail,
  type TLinkFound,
  copiesOf,
  lookAtLink,
  whyOfLink,
} from "@palaloe/contracts";
import { useMemo, useState } from "react";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import { useLinksFound } from "@/services/detectors";
import { type TChatMessage, useOriginal } from "@/services/inbox";
import { useChecks } from "@/services/scans";
import { cn } from "@/utils/classname";

/** What an email has over a chat message: a subject, copies and a layout. */

const bare = (subject: string) =>
  subject.replace(/^\s*((re|fwd?|bls|balas|aw)\s*:\s*)+/i, "").trim();

/** The messages another subject starts at, and that subject. */
export function subjectsOf(messages: TChatMessage[]) {
  const starts = new Map<string, string>();
  let last: string | null = null;
  for (const { id, email } of messages) {
    if (!email) continue;
    const subject = bare(email.subject);
    if (subject !== last) starts.set(id, subject || t("No subject"));
    last = subject;
  }
  return starts;
}

export function SubjectMark({ children }: { children: string }) {
  return (
    <h3 className="mt-5 flex items-center gap-2 text-sm font-semibold">
      <Icon
        icon="solar:letter-linear"
        className="text-subtle-foreground size-4 shrink-0"
        aria-hidden
      />
      <span className="min-w-0 break-words">{children}</span>
      <span className="bg-border h-px min-w-6 flex-1" />
    </h3>
  );
}

const LONG = { characters: 1400, lines: 18 };

/** Shows the start of a long one, until someone wants the rest. */
export function useFolded(text: string, isEmail: boolean) {
  const [open, setOpen] = useState(false);
  const isLong =
    isEmail &&
    (text.length > LONG.characters || text.split("\n").length > LONG.lines);
  return { isFolded: isLong && !open, unfold: () => setOpen(true) };
}

const FOOT_BUTTON =
  "hover:text-foreground focus-visible:ring-ring/50 rounded-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none";

/** Under the text: who else got it, and the way it looked. */
export function EmailFoot({
  id,
  email,
  onUnfold,
}: {
  id: string;
  email: TCrmEmail;
  onUnfold?: () => void;
}) {
  const [shown, setShown] = useState(false);
  if (
    !onUnfold &&
    !email.hasOriginal &&
    !email.isForged &&
    !email.sentBy &&
    email.cc.length === 0
  )
    return null;
  return (
    <div className="text-muted-foreground mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {email.isForged ? (
        <span
          title={t(
            "Your mailbox couldn't confirm that it comes from this address",
          )}
          className="text-warning flex items-center gap-1 font-medium"
        >
          <Icon
            icon="solar:shield-warning-linear"
            className="size-3.5"
            aria-hidden
          />
          {t("Sender not confirmed")}
        </span>
      ) : null}
      {email.sentBy ? (
        <span
          title={t("It asks to answer this customer, but someone else sent it")}
          className="text-warning flex min-w-0 items-center gap-1 font-medium"
        >
          <Icon
            icon="solar:letter-opened-linear"
            className="size-3.5 shrink-0"
            aria-hidden
          />
          <span className="truncate">
            {t("Sent by {address}", { address: email.sentBy })}
          </span>
        </span>
      ) : null}
      {onUnfold ? (
        <button type="button" className={FOOT_BUTTON} onClick={onUnfold}>
          {t("Show all of it")}
        </button>
      ) : null}
      {email.hasOriginal ? (
        <button
          type="button"
          className={FOOT_BUTTON}
          onClick={() => setShown(true)}
        >
          {t("Original")}
        </button>
      ) : null}
      {email.cc.length > 0 ? (
        <span className="min-w-0 truncate" title={email.cc.join(", ")}>
          {t("Cc")} {email.cc.join(", ")}
        </span>
      ) : null}
      {shown ? (
        <Original
          id={id}
          subject={email.subject}
          onClose={() => setShown(false)}
        />
      ) : null}
    </div>
  );
}

const LEADS_OUT = /^(https?:|mailto:|tel:)/i;
const LINKS = "a[href], area[href]";

/**
 * The email with its links where they can be seen: nothing in it says what the others
 * are relative to, and one in a drawing is written like any other. What leads nowhere
 * outside is no link.
 */
function plainly(html: string): string {
  let now = html;
  // Written out and read again it may be another page. Until it stays the same.
  for (let i = 0; i < 4; i++) {
    const next = cleaned(now);
    if (next === now) return next;
    now = next;
  }
  return now;
}

function cleaned(html: string): string {
  const page = new DOMParser().parseFromString(html, "text/html");
  for (const one of page.querySelectorAll(
    "base, meta[http-equiv], link, script, template, iframe, object, embed",
  )) {
    one.remove();
  }
  for (const link of page.querySelectorAll("*")) {
    const drawn = link.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    const isLink = /^(a|area)$/i.test(link.localName);
    if (isLink && drawn && !link.hasAttribute("href")) {
      link.setAttribute("href", drawn);
    }
    if (isLink) {
      link.removeAttributeNS("http://www.w3.org/1999/xlink", "href");
      link.removeAttribute("xlink:href");
    }
    // They change what a link leads to after it was looked at.
    if (/^(set|animate.*)$/i.test(link.localName)) link.remove();
  }
  for (const link of page.querySelectorAll(LINKS)) {
    const href = (link.getAttribute("href") ?? "").trim();
    if (href.startsWith("#")) continue;
    if (URL.canParse(href) && LEADS_OUT.test(new URL(href).protocol)) {
      link.setAttribute("href", new URL(href).href);
    } else link.removeAttribute("href");
  }
  return page.documentElement.outerHTML;
}

/**
 * Takes the way out of links that look like a trap, and writes beside them where they
 * would have gone. In the frame nothing can ask first, so there it does not open.
 */
function withoutTraps(html: string, found: Map<string, TLinkFound>): string {
  const page = new DOMParser().parseFromString(html, "text/html");
  let isChanged = false;
  for (const link of page.querySelectorAll<HTMLElement>(LINKS)) {
    const href = link.getAttribute("href") ?? "";
    const known = found.get(href)?.look;
    const look =
      known?.verdict === "dangerous"
        ? known
        : lookAtLink(href, link.textContent ?? "");
    // Newsletters count who reads them by sending every link past themselves.
    if (!look || look.reason === "other") continue;
    isChanged = true;
    link.removeAttribute("href");
    link.setAttribute("title", `${whyOfLink(look)}: ${look.host}`);
    const mark = page.createElement("span");
    mark.textContent = ` ⚠ ${look.host}`;
    mark.setAttribute(
      "style",
      "color:#c42f33;font:600 12px/1.4 sans-serif;text-decoration:none",
    );
    link.append(mark);
  }
  return isChanged ? page.documentElement.outerHTML : html;
}

const MOST_ASKED = 120;
/** Every link in it, once. */
const linksIn = (html: string) => [
  ...new Set(
    [
      ...new DOMParser()
        .parseFromString(html, "text/html")
        .querySelectorAll("a[href^='http'], area[href^='http']"),
    ]
      .map((link) => link.getAttribute("href") ?? "")
      .slice(0, MOST_ASKED),
  ),
];

/**
 * The email in a frame of its own that runs nothing and knows nobody. Pictures
 * from elsewhere tell the sender it was opened, so they wait to be asked for.
 */
function Original({
  id,
  subject,
  onClose,
}: {
  id: string;
  subject: string;
  onClose: () => void;
}) {
  const { data: sent, isError, refetch } = useOriginal(id);
  const data = useMemo(() => sent && plainly(sent), [sent]);
  const { data: checks } = useChecks();
  const links = useMemo(() => (data ? linksIn(data) : []), [data]);
  const found = useLinksFound(links);
  const html = useMemo(
    () => (data && checks?.links !== false ? withoutTraps(data, found) : data),
    [data, checks, found],
  );
  const [withPictures, setWithPictures] = useState(false);
  const hasPictures =
    !!html && /(src|background)\s*=\s*["']?https?:/i.test(html);
  const allowed = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${withPictures ? " https: http:" : ""}`;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="flex h-[86svh] max-w-3xl flex-col gap-3"
      >
        <DialogHeader className="pb-0">
          <DialogTitle className="truncate pr-8">
            {subject || t("No subject")}
          </DialogTitle>
        </DialogHeader>
        {hasPictures && !withPictures ? (
          <div className="bg-muted/60 flex items-center gap-3 rounded-lg py-1.5 pr-1.5 pl-3 text-xs">
            <span className="text-muted-foreground flex-1">
              {t("Pictures are left out, so the sender isn't told.")}
            </span>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setWithPictures(true)}
            >
              {t("Show them")}
            </Button>
          </div>
        ) : null}
        {isError ? (
          <ErrorState
            title={t("Couldn't load it")}
            onRetry={() => void refetch()}
            className="flex-1"
          />
        ) : html === undefined ? (
          <Skeleton className="flex-1 rounded-lg" />
        ) : (
          <iframe
            key={String(withPictures)}
            title={subject || "Email"}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            srcDoc={`<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${allowed}"><meta name="referrer" content="no-referrer"><base target="_blank">${html}`}
            className="min-h-0 flex-1 rounded-lg border bg-white [color-scheme:light]"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

// --- Writing one ----------------------------------------------------------------

export type TEnvelope = { subject: string; cc: string };

/**
 * Whom the last person to write had in Cc, as the API has it: what wrote itself in
 * between went to the customer alone.
 */
function copiesAt(messages: TChatMessage[], last?: TCrmEmail | null) {
  const by = messages.findLast(
    ({ email, sender, isAutomatic }) =>
      email && sender !== "AI" && !isAutomatic,
  );
  return last && by?.email && bare(by.email.subject) === bare(last.subject)
    ? copiesOf(by.email, by.sender)
    : [];
}

/** What an answer goes out with, going on from the last email there. */
export function envelopeOf(messages: TChatMessage[]): TEnvelope {
  const last = messages.findLast(({ email }) => email);
  return {
    subject: last?.email ? `Re: ${bare(last.email.subject)}`.trim() : "",
    cc: copiesAt(messages, last?.email).join(", "),
  };
}

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const addressesIn = (text: string) =>
  text
    .split(/[\s,;]+/)
    .map((one) => one.trim())
    .filter(Boolean);
export const badAddress = (cc: string) =>
  addressesIn(cc).find((one) => !ADDRESS.test(one));

/** For the API: only what is not as it would be anyway. */
export function changedIn(now: TEnvelope, before: TEnvelope) {
  return {
    ...(now.subject.trim() && now.subject !== before.subject
      ? { subject: now.subject.trim() }
      : {}),
    ...(now.cc !== before.cc ? { cc: addressesIn(now.cc) } : {}),
  };
}

/** Over the text: subject and copies, one quiet line each. */
export function EnvelopeFields({
  value,
  onChange,
  disabled,
}: {
  value: TEnvelope;
  onChange: (value: TEnvelope) => void;
  disabled: boolean;
}) {
  const [withCc, setWithCc] = useState(false);
  const showsCc = withCc || value.cc !== "";
  const bad = badAddress(value.cc);
  const field =
    "placeholder:text-subtle-foreground min-w-0 flex-1 bg-transparent outline-none disabled:cursor-not-allowed";
  return (
    <div className="text-muted-foreground flex flex-col px-4 pt-2 text-base sm:text-[0.8125rem]">
      <div className="flex h-8 items-center gap-2 border-b">
        <input
          value={value.subject}
          disabled={disabled}
          maxLength={300}
          placeholder={t("Subject")}
          aria-label={t("Subject")}
          onChange={(event) =>
            onChange({ ...value, subject: event.target.value })
          }
          className={cn(field, "text-foreground font-medium")}
        />
        {showsCc ? null : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setWithCc(true)}
            className={cn(FOOT_BUTTON, "text-xs")}
          >
            {t("Cc")}
          </button>
        )}
      </div>
      {showsCc ? (
        <label className="flex h-8 items-center gap-2 border-b">
          <span className="text-subtle-foreground text-xs">{t("Cc")}</span>
          <input
            value={value.cc}
            disabled={disabled}
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={withCc}
            aria-invalid={!!bad}
            onChange={(event) => onChange({ ...value, cc: event.target.value })}
            className={cn(field, bad && "text-destructive")}
          />
        </label>
      ) : null}
    </div>
  );
}
