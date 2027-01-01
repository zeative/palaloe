"use client";

import { OWNER } from "@palaloe/contracts";
import Link from "next/link";
import { AccessStrip } from "@/components/access-strip";
import { AddButton } from "@/components/add-button";
import { ChannelMarks } from "@/components/channel-picker";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { Page } from "@/components/page";
import { Skeleton } from "@/components/ui/skeleton";
import { roleName } from "@/constants/features";
import { t, tn } from "@/i18n";
import { useRoles } from "@/services/roles";
import { useAuth } from "@/stores/auth";

/** Every role, with what it opens. The owner makes more of them. */
export function RoleList() {
  const { user } = useAuth();
  const { data: roles, isError, refetch } = useRoles();
  return (
    <Page
      count={roles?.length}
      actions={
        user.role === OWNER ? (
          <AddButton href="/roles/new">{t("New role")}</AddButton>
        ) : null
      }
    >
      {isError && !roles ? (
        <ErrorState
          title={t("Couldn't load the roles")}
          onRetry={() => void refetch()}
        />
      ) : (
        <ul
          className="mx-auto flex w-full max-w-[47rem] flex-col px-(--gutter) pt-3 pb-12"
          aria-busy={!roles}
        >
          {!roles
            ? [0, 1, 2, 3].map((i) => (
                <li key={i} className="flex flex-col gap-2.5 py-3.5">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-5.5 w-80 max-w-full" />
                </li>
              ))
            : roles.map(({ id, name, access, people, channels, closed }) => (
                <li key={id}>
                  <Link
                    href={`/roles/${id}`}
                    className="hover:bg-accent/35 active:bg-accent/60 focus-visible:ring-ring/50 -mx-3 flex items-center gap-4 rounded-2xl px-3 py-3.5 transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-2">
                      <span className="flex items-baseline gap-2">
                        <span className="font-display truncate text-[1.0625rem] leading-6 font-bold tracking-[-0.02em]">
                          {roleName(id, name)}
                        </span>
                        {people > 0 ? (
                          <span className="text-subtle-foreground shrink-0 text-xs">
                            {tn(people, "{n} person", "{n} people")}
                          </span>
                        ) : null}
                        {channels ? (
                          <ChannelMarks
                            channels={channels}
                            className="self-center"
                          />
                        ) : null}
                        {closed.length > 0 ? (
                          <span className="text-subtle-foreground flex shrink-0 items-center gap-1 self-center text-xs">
                            <Icon
                              icon="solar:lock-keyhole-minimalistic-linear"
                              className="size-3.5"
                              aria-hidden
                            />
                            {tn(closed.length, "{n} closed", "{n} closed")}
                          </span>
                        ) : null}
                      </span>
                      <AccessStrip access={access} />
                    </span>
                    <Icon
                      icon="solar:alt-arrow-right-linear"
                      className="text-subtle-foreground size-4 shrink-0"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
        </ul>
      )}
    </Page>
  );
}
