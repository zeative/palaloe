"use client";

import { OWNER, type TUser, isWithin } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AddButton } from "@/components/add-button";
import { ChannelMarks } from "@/components/channel-picker";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorState } from "@/components/error-state";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { RowMenu } from "@/components/list";
import { Page } from "@/components/page";
import { Time } from "@/components/time";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { roleName } from "@/constants/features";
import { t, tx } from "@/i18n";
import {
  TEAM_KEY,
  listTeam,
  removeMember,
  turnOffTwoStepOf,
} from "@/services/account";
import { useAuth, useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { MemberDialog } from "./member-dialog";

/** Everyone who shares the inbox, and adding, changing and removing them. */
export function TeamView() {
  const { user } = useAuth();
  const mayChange = useMay()("team", "edit");
  // The same as the API: not someone who may do more than you.
  const canHandle = (person: TUser) =>
    mayChange &&
    (user.role === OWNER ||
      person.id === user.id ||
      (person.role !== OWNER &&
        isWithin(person.access, user.access) &&
        (user.channels === null ||
          !!person.channels?.every((one) => user.channels?.includes(one)))));
  const client = useQueryClient();
  const {
    data: team,
    isError,
    refetch,
  } = useQuery({ queryKey: TEAM_KEY, queryFn: listTeam });
  // "Get started" links here to add the first person.
  const adding = useSearchParams().get("add") === "true" && mayChange;
  const [editing, setEditing] = useState<TUser | "new" | null>(
    adding ? "new" : null,
  );
  const [removing, setRemoving] = useState<TUser | null>(null);

  const remove = useMutation({
    mutationFn: (person: TUser) => removeMember(person.id),
    onSuccess: (_answer, { fullName }) => {
      void client.invalidateQueries({ queryKey: TEAM_KEY });
      toast.success(t("{name} was removed", { name: fullName }));
      setRemoving(null);
    },
    onError: (error) => toast.error((error as unknown as TApiError).message),
  });

  const turnOff = useMutation({
    mutationFn: (person: TUser) => turnOffTwoStepOf(person.id),
    onSuccess: (_answer, { fullName }) => {
      void client.invalidateQueries({ queryKey: TEAM_KEY });
      toast.success(
        t("{name} signs in with the password alone now", { name: fullName }),
      );
    },
    onError: (error) => toast.error((error as unknown as TApiError).message),
  });

  return (
    <Page
      count={team?.length}
      actions={
        mayChange ? (
          <AddButton onClick={() => setEditing("new")}>
            {t("Add someone")}
          </AddButton>
        ) : null
      }
    >
      {isError ? (
        <ErrorState
          title={t("Couldn't load the team")}
          onRetry={() => void refetch()}
        />
      ) : (
        <ul
          className="mx-auto w-full max-w-[47rem] px-(--gutter) pt-3 pb-12"
          aria-busy={!team}
        >
          {!team
            ? [0, 1, 2].map((i) => (
                <li key={i} className="flex items-center gap-4 py-3.5">
                  <Skeleton className="size-11 rounded-full" />
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3.5 w-44" />
                  </div>
                </li>
              ))
            : team.map((person) => {
                const isSelf = person.id === user.id;
                return (
                  <li
                    key={person.id}
                    className="group/row has-[button]:hover:bg-accent/35 relative -mx-3 flex items-center gap-4 rounded-2xl px-3 py-3 transition-colors duration-(--duration-fast)"
                  >
                    <ContactAvatar name={person.fullName} size={44} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <h2 className="font-display flex items-baseline gap-2 text-[1.0625rem] leading-6 font-bold tracking-[-0.02em]">
                        {canHandle(person) ? (
                          <button
                            type="button"
                            onClick={() => setEditing(person)}
                            className="truncate after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[color-mix(in_srgb,var(--ring)_50%,transparent)]"
                          >
                            {person.fullName}
                          </button>
                        ) : (
                          <span className="truncate">{person.fullName}</span>
                        )}
                        {isSelf ? (
                          <span className="text-subtle-foreground font-sans text-xs font-normal tracking-normal">
                            {t("you")}
                          </span>
                        ) : null}
                        {person.hasTwoStep ? (
                          <span title={t("Signs in with two steps")}>
                            <Icon
                              icon="solar:shield-check-linear"
                              className="text-subtle-foreground size-3.5 translate-y-0.5"
                              aria-label={t("Signs in with two steps")}
                            />
                          </span>
                        ) : null}
                      </h2>
                      <p className="text-muted-foreground truncate text-sm">
                        {person.email}
                      </p>
                    </div>
                    {person.channels ? (
                      <ChannelMarks
                        channels={person.channels}
                        className="shrink-0"
                      />
                    ) : null}
                    <div className="flex shrink-0 flex-col items-end">
                      <span className="text-sm">
                        {roleName(person.role, person.roleName)}
                      </span>
                      <span className="text-subtle-foreground text-xs max-sm:hidden">
                        {tx("since {time}", {
                          time: <Time value={person.createdAt} as="date" />,
                        })}
                      </span>
                    </div>
                    {canHandle(person) && !isSelf ? (
                      <span className="relative z-10">
                        <RowMenu
                          label={t("Actions for {name}", {
                            name: person.fullName,
                          })}
                        >
                          <DropdownMenuItem onSelect={() => setEditing(person)}>
                            <Icon
                              icon="solar:pen-linear"
                              className="size-4"
                              aria-hidden
                            />
                            {t("Edit")}
                          </DropdownMenuItem>
                          {person.hasTwoStep ? (
                            <DropdownMenuItem
                              onSelect={() => turnOff.mutate(person)}
                            >
                              <Icon
                                icon="solar:shield-cross-linear"
                                className="size-4"
                                aria-hidden
                              />
                              {t("Turn off two-step")}
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onSelect={() => setRemoving(person)}
                          >
                            <Icon
                              icon="solar:user-minus-rounded-linear"
                              className="size-4"
                              aria-hidden
                            />
                            {t("Remove")}
                          </DropdownMenuItem>
                        </RowMenu>
                      </span>
                    ) : mayChange ? (
                      <span aria-hidden className="w-7" />
                    ) : null}
                  </li>
                );
              })}
        </ul>
      )}

      {editing ? (
        <MemberDialog
          member={editing === "new" ? null : editing}
          isSelf={editing !== "new" && editing.id === user.id}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && !remove.isPending && setRemoving(null)}
        title={t("Remove {name}?", { name: removing?.fullName })}
        description={t("Their open chats go back to Unassigned.")}
        confirmLabel={t("Remove")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() => {
          if (removing) remove.mutate(removing);
        }}
      />
    </Page>
  );
}
