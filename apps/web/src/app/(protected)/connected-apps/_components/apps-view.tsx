"use client";

import { MCP_PATH, type TMcpApp } from "@palaloe/contracts";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { AppLogo } from "@/components/app-logo";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyValue } from "@/components/copy";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { OutLink } from "@/components/out-link";
import { Notice, Page, Section } from "@/components/page";
import { DOCS } from "@/components/service";
import { Time } from "@/components/time";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { t, tx } from "@/i18n";
import { useDisconnectApp, useMcpApps } from "@/services/mcp";
import { useAuth, useMay } from "@/stores/auth";
import { HowTo } from "./how-to";

const never = () => () => undefined;
/** Where this install is opened now, when it does not know its own address. */
const useOrigin = () =>
  useSyncExternalStore(
    never,
    () => window.location.origin,
    () => "",
  );

/** Claude, ChatGPT and others that work in here: how they get in, and who is. */
export function AppsView() {
  const { data, isError, refetch } = useMcpApps();
  const disconnect = useDisconnectApp();
  const [leaving, setLeaving] = useState<TMcpApp | null>(null);
  const may = useMay();
  const here = useOrigin();
  const address = `${data?.address ?? here}${MCP_PATH}`;
  return (
    <Page narrow>
      {data && !data.isReachable ? (
        <Notice
          action={
            may("app", "edit") ? (
              <Link
                href="/domain"
                className="text-foreground text-sm font-medium underline underline-offset-4"
              >
                {t("Domain")}
              </Link>
            ) : null
          }
        >
          {t("Claude and ChatGPT need a domain with https.")}
        </Notice>
      ) : null}
      <Section
        id="address"
        title={t("Address")}
        action={<OutLink href={`${DOCS}/mcp.md`}>{t("Guide")}</OutLink>}
        bodyClassName="gap-5"
      >
        <CopyValue label="MCP" value={address} />
        <HowTo address={address} />
      </Section>
      <Section id="apps" title={t("Connected")}>
        {isError && !data ? (
          <ErrorState
            title={t("Couldn't load them")}
            onRetry={() => void refetch()}
          />
        ) : !data ? (
          <Skeleton className="h-12 w-full" />
        ) : data.apps.length === 0 ? (
          <span className="text-subtle-foreground text-sm">{t("None")}</span>
        ) : (
          <ul className="-my-1.5 flex flex-col">
            {data.apps.map((one) => (
              <Row key={one.id} app={one} onLeave={() => setLeaving(one)} />
            ))}
          </ul>
        )}
      </Section>
      <ConfirmDialog
        open={leaving !== null}
        onOpenChange={(open) => !open && setLeaving(null)}
        title={t("Disconnect {name}?", { name: leaving?.name })}
        description={t("It is shut out at once.")}
        confirmLabel={t("Disconnect")}
        confirmVariant="destructive"
        isConfirming={disconnect.isPending}
        onConfirm={() => {
          if (!leaving) return;
          disconnect.mutate(leaving.id, { onSettled: () => setLeaving(null) });
        }}
      />
    </Page>
  );
}

function Row({ app, onLeave }: { app: TMcpApp; onLeave: () => void }) {
  const { name, host, level, who, createdAt, usedAt } = app;
  const { user } = useAuth();
  return (
    <li className="group/row flex min-h-14 items-center gap-3 py-1.5">
      <span className="bg-muted grid size-9 shrink-0 place-items-center rounded-xl">
        <AppLogo host={host} className="size-[1.125rem]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{name}</span>
          {level === "view" ? (
            <span className="text-muted-foreground shrink-0 rounded-md border px-1.5 text-xs leading-5">
              {t("View only")}
            </span>
          ) : null}
        </span>
        <span className="text-subtle-foreground flex min-w-0 gap-2 text-xs">
          {who.id === user.id ? null : (
            <span className="truncate">{who.name}</span>
          )}
          <span className="truncate">{host}</span>
          <span className="shrink-0">
            {usedAt
              ? tx("Used {time}", { time: <Time value={usedAt} /> })
              : tx("Connected {time}", { time: <Time value={createdAt} /> })}
          </span>
        </span>
      </span>
      <RowMenu label={t("More for {name}", { name })}>
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onSelect={onLeave}
        >
          <Icon
            icon="solar:close-circle-linear"
            className="size-4"
            aria-hidden
          />
          {t("Disconnect")}
        </DropdownMenuItem>
      </RowMenu>
    </li>
  );
}
