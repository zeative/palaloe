"use client";

import type { TFieldError, TServiceTry } from "@palaloe/contracts";
import Link from "next/link";
import { CopyBlock } from "@/components/copy";
import { Field } from "@/components/field";
import { Status } from "@/components/status";
import { Input } from "@/components/ui/input";
import { REPOSITORY } from "@/constants/brand";
import { t } from "@/i18n";

/** What a company's own service is set up with, wherever that is. */

export const DOCS = `${REPOSITORY}/blob/main/docs`;

/** "acme.com/hooks", without what is the same everywhere. */
export const placeOf = (url: string) =>
  url.replace(/^https?:\/\//, "").replace(/\/$/, "");
export const hostOf = (url: string) =>
  URL.canParse(url) ? new URL(url).host : url;

/** As it is typed: undefined leaves the one that is kept, null takes it away. */
export type TTypedKey = string | null | undefined;

/** Where it is, and the key it wants to see. */
export function ServiceFields({
  id,
  url,
  onUrl,
  typedKey,
  onKey,
  hasKey,
  errors = [],
  isSigned = true,
  autoFocus,
}: {
  id: string;
  url: string;
  onUrl: (url: string) => void;
  typedKey: TTypedKey;
  onKey: (key: TTypedKey) => void;
  /** One is kept already. */
  hasKey: boolean;
  errors?: TFieldError[];
  /** It can check that it was us. An MCP server only knows a key. */
  isSigned?: boolean;
  autoFocus?: boolean;
}) {
  const problem = (name: string) =>
    errors.find(({ field }) => field === name || field.endsWith(`.${name}`))
      ?.message;
  const isKept = hasKey && typedKey === undefined;
  return (
    <>
      <Field
        id={`${id}-url`}
        label={t("Address")}
        error={problem("url")}
        action={
          isSigned ? (
            <Link
              href="/webhooks#signing"
              className="tap text-muted-foreground hover:text-foreground text-xs"
            >
              {t("Signing key")}
            </Link>
          ) : null
        }
      >
        <Input
          id={`${id}-url`}
          type="url"
          inputMode="url"
          value={url}
          onChange={(event) => onUrl(event.target.value)}
          placeholder="https://"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          autoFocus={autoFocus}
        />
      </Field>
      <Field
        id={`${id}-key`}
        label={t("Key")}
        optional={!isKept}
        error={problem("key")}
        action={
          isKept ? (
            <button
              type="button"
              className="tap text-muted-foreground hover:text-foreground text-xs"
              onClick={() => onKey(null)}
            >
              {t("Remove")}
            </button>
          ) : null
        }
      >
        <Input
          id={`${id}-key`}
          type="password"
          value={typedKey ?? ""}
          onChange={(event) =>
            onKey(event.target.value || (hasKey ? undefined : null))
          }
          placeholder={isKept ? "••••••••" : "Authorization: Bearer …"}
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
        />
      </Field>
    </>
  );
}

const pretty = (text: string) => {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
};

/** What came back when it was tried. */
export function Tried({ result }: { result: TServiceTry }) {
  const { isFine, status, ms, answer } = result;
  return (
    <div className="flex min-w-0 flex-col gap-2" role="status">
      <Status shape={isFine ? "done" : "failed"}>
        {isFine
          ? t("{status}, in {ms} ms", { status, ms })
          : (status ?? t("No answer"))}
      </Status>
      <CopyBlock
        label={t("answer")}
        value={pretty(answer) || `(${t("empty")})`}
      />
    </div>
  );
}
