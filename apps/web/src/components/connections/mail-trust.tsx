"use client";

import type { TMailTrust } from "@palaloe/contracts";
import { CopyButton, CopyValue } from "@/components/copy";
import { OutLink } from "@/components/out-link";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { inWords, t } from "@/i18n";
import { useMailTrust } from "@/services/connections";

const CHECKS = inWords(
  (): Record<
    TMailTrust["checks"][number]["id"],
    { name: string; about: string }
  > => ({
    mx: { name: "MX", about: t("Brings your mail here") },
    spf: { name: "SPF", about: t("Who may send for your domain") },
    dkim: { name: "DKIM", about: t("A signature on every mail") },
    dmarc: { name: "DMARC", about: t("What to do with forged mail") },
  }),
);

/** Whether answers reach the inbox rather than spam, and what to add if not. */
export function MailTrust({ address }: { address: string }) {
  const { data: trust, isFetching, refetch } = useMailTrust(address);
  if (!trust) return <Skeleton className="h-24 w-full rounded-xl" />;
  const isFine = trust.checks.every(({ isThere }) => isThere);
  const comesIn = trust.checks.every(
    ({ id, isThere }) => id !== "mx" || isThere,
  );
  return (
    <section className="flex flex-col gap-3 rounded-xl border px-3.5 py-3">
      <header className="flex items-center gap-2 text-sm">
        <StatusGlyph shape={isFine ? "done" : "waiting"} />
        <h3 className="flex-1 font-medium">
          {isFine
            ? t("Your domain vouches for this mail")
            : comesIn
              ? t("It may land in spam")
              : t("Mail doesn't come in yet")}
        </h3>
        {trust.isTheirs ? null : (
          <Button
            variant="ghost"
            size="xs"
            isLoading={isFetching}
            onClick={() => void refetch()}
          >
            {t("Check again")}
          </Button>
        )}
      </header>
      {trust.forwardTo ? (
        <CopyValue
          label={t("Forward {address} to", { address })}
          value={trust.forwardTo}
        />
      ) : null}
      {trust.isTheirs ? (
        <p className="text-muted-foreground text-xs">
          {t("Nothing to set up.")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {trust.checks.map(({ id, isThere, record, url }) => (
            <li key={id} className="flex flex-col gap-1.5 text-sm">
              <div className="flex items-center gap-2">
                <StatusGlyph
                  shape={
                    isThere ? "done" : isThere === null ? "draft" : "failed"
                  }
                  className="size-3.5"
                />
                <span className="font-medium">{CHECKS()[id].name}</span>
                <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
                  {isThere === null
                    ? t("Not found where it usually is")
                    : CHECKS()[id].about}
                </span>
                {isThere ? null : url ? (
                  <OutLink href={url}>{t("Switch it on")}</OutLink>
                ) : record && trust.dns ? (
                  <OutLink href={trust.dns.url}>{trust.dns.name}</OutLink>
                ) : null}
              </div>
              {record ? (
                <dl className="bg-muted/60 flex flex-col gap-1 rounded-lg py-1.5 pr-1.5 pl-3 text-xs">
                  {[
                    [record.type, record.name],
                    [t("Value"), record.value],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center gap-2">
                      <dt className="text-subtle-foreground w-9 shrink-0">
                        {label}
                      </dt>
                      <dd className="min-w-0 flex-1 truncate font-mono">
                        {value}
                      </dd>
                      <CopyButton value={value} label={label!} />
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
