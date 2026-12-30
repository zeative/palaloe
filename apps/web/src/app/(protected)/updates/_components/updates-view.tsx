"use client";

import { type TRelease, type TUpdates, isNewer } from "@palaloe/contracts";
import { useEffect, useRef } from "react";
import { CopyBlock } from "@/components/copy";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { Notice, Page, Section, SettingRow } from "@/components/page";
import { StatusGlyph } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { datesIn, said, t } from "@/i18n";
import { useUpdateActions, useUpdates } from "@/services/updates";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";

/** Without the updater. On a panel it takes one line, and is a button from then on. */
const byHand = (panel: string | null) =>
  panel
    ? `# ${t("In {panel}: Environment, then Deploy", { panel })}
COMPOSE_PROFILES=updates`
    : `# ${t("where you installed it")}
git pull
docker compose up -d --build`;

/** The version that runs, the one that is out, and what each of them brought. */
export function UpdatesView() {
  const { data, isError, refetch } = useUpdates({ everyMs: 10_000 });
  const { check, install, change } = useUpdateActions();

  // The page that is open belongs to the old version.
  const first = useRef<string | null>(null);
  useEffect(() => {
    if (!data) return;
    first.current ??= data.version;
    if (first.current !== data.version) window.location.reload();
  }, [data]);

  return (
    <Page narrow>
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load the updates")}
          onRetry={() => void refetch()}
        />
      ) : !data ? (
        <div className="flex items-center gap-4 px-(--gutter) pt-6">
          <Skeleton className="size-14 rounded-2xl" />
          <Skeleton className="h-8 w-40" />
        </div>
      ) : (
        <>
          {data.work?.state === "failed" ? (
            <Notice
              tone="danger"
              role="alert"
              action={
                <Button
                  variant="outline"
                  size="xs"
                  isLoading={install.isPending}
                  onClick={() => install.mutate()}
                >
                  {t("Try again")}
                </Button>
              }
            >
              {data.work.problem
                ? said(data.work.problem)
                : t("The update did not come off.")}
            </Notice>
          ) : null}
          <Now
            data={data}
            onCheck={() => check.mutate()}
            checking={check.isPending}
            onInstall={() => install.mutate()}
            installing={install.isPending}
          />
          {data.isNew && !data.canUpdate ? (
            <Section title={t("Get it")} className="border-t">
              <CopyBlock label={t("the commands")} value={byHand(data.panel)} />
            </Section>
          ) : null}
          <Section title={t("New versions")} className="border-t">
            <SettingRow label={t("Look for them")}>
              <Switch
                checked={data.isWatched}
                aria-label={t("Look for new versions")}
                onCheckedChange={(isWatched) =>
                  change.mutate({
                    isWatched,
                    ...(isWatched ? {} : { isAutomatic: false }),
                  })
                }
              />
            </SettingRow>
            <SettingRow
              label={t("Update by itself, at night")}
              hint={
                data.canUpdate || data.isAutomatic
                  ? undefined
                  : t("Needs {line} in {place}", {
                      line: "COMPOSE_PROFILES=updates",
                      place: data.panel ? t("Environment") : ".env",
                    })
              }
            >
              <Switch
                checked={data.isAutomatic}
                disabled={
                  !data.isWatched || (!data.canUpdate && !data.isAutomatic)
                }
                aria-label={t("Update by itself, at night")}
                onCheckedChange={(isAutomatic) =>
                  change.mutate({
                    isAutomatic,
                    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                  })
                }
              />
            </SettingRow>
          </Section>
          {data.releases.map((release) => (
            <Release
              key={release.version}
              release={release}
              running={data.version}
            />
          ))}
        </>
      )}
    </Page>
  );
}

function Now({
  data,
  onCheck,
  checking,
  onInstall,
  installing,
}: {
  data: TUpdates;
  onCheck: () => void;
  checking: boolean;
  onInstall: () => void;
  installing: boolean;
}) {
  const canEdit = useCanEdit();
  const { version, latest, isNew, canUpdate, isLooking, isWatched, work } =
    data;
  const isBusy = work?.state === "asked" || work?.state === "running";
  return (
    <div className="flex flex-wrap items-center gap-4 px-(--gutter) pt-6 pb-8">
      <span
        className={cn(
          "grid size-14 shrink-0 place-items-center rounded-2xl",
          isNew || isBusy
            ? "bg-brand text-brand-foreground"
            : "bg-foreground text-background",
        )}
      >
        {isBusy ? (
          <Spinner className="size-6" />
        ) : (
          <Icon
            icon={
              isNew ? "solar:arrow-up-linear" : "solar:box-minimalistic-linear"
            }
            className="size-6"
            aria-hidden
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-2xl leading-8 font-bold tracking-[-0.03em] tabular-nums">
          {isBusy ? work?.version : isNew ? latest : version}
        </h2>
        <p
          role="status"
          className="text-muted-foreground flex items-center gap-1.5 text-sm"
        >
          {isBusy ? (
            work?.state === "asked" ? (
              t("Starting…")
            ) : (
              t("Updating. Away for a minute, then back.")
            )
          ) : isNew ? (
            t("Is out. You have {version}", { version })
          ) : latest ? (
            <>
              <StatusGlyph shape="done" />
              {t("Up to date")}
            </>
          ) : isLooking ? (
            t("Looking…")
          ) : (
            t("Installed")
          )}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2 empty:hidden max-sm:w-full max-sm:*:flex-1">
        {isWatched ? null : (
          <Button
            variant={isNew ? "ghost" : "outline"}
            size="sm"
            isLoading={checking}
            disabled={isBusy}
            onClick={onCheck}
          >
            {t("Look now")}
          </Button>
        )}
        {isNew && canUpdate && canEdit ? (
          <Button
            size="sm"
            isLoading={installing || isBusy}
            onClick={onInstall}
          >
            {t("Update")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Release({
  release: { version, date, parts },
  running,
}: {
  release: TRelease;
  running: string;
}) {
  return (
    <Section
      title={
        <span className="flex flex-wrap items-center gap-2 tabular-nums">
          {version}
          {isNewer(version, running) ? (
            <Badge variant="brand">{t("New")}</Badge>
          ) : version === running ? (
            <Badge variant="secondary">
              {t("Yours|the version that runs here")}
            </Badge>
          ) : null}
        </span>
      }
      description={
        date
          ? new Date(`${date}T00:00:00Z`).toLocaleDateString(datesIn(), {
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            })
          : undefined
      }
      bodyClassName="gap-5"
    >
      {parts.map(({ name, items }) => (
        <section key={name} aria-label={`${version}, ${name}`}>
          <h3 className="text-muted-foreground mb-1.5 text-xs font-medium">
            {name}
          </h3>
          <ul className="flex flex-col gap-1.5 text-sm">
            {items.map((item) => (
              <li key={item} className="flex gap-2.5">
                <span
                  aria-hidden
                  className="bg-subtle-foreground/60 mt-2 size-1 shrink-0 rounded-full"
                />
                <span className="min-w-0">
                  <Words text={item} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Section>
  );
}

/** Bold, code and links: all that a changelog uses. */
function Words({ text }: { text: string }) {
  return text
    .split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:[^)\s]+\))/)
    .map((part, i) => {
      if (part.startsWith("**"))
        return (
          <strong key={i} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        );
      if (part.startsWith("`"))
        return (
          <code
            key={i}
            className="bg-muted rounded px-1 py-0.5 font-mono text-[0.85em]"
          >
            {part.slice(1, -1)}
          </code>
        );
      const link = /^\[([^\]]+)\]\((.+)\)$/.exec(part);
      return link ? (
        <a
          key={i}
          href={link[2]}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          {link[1]}
        </a>
      ) : (
        part
      );
    });
}
