"use client";

import type { TUser } from "@palaloe/contracts";
import { Icon } from "@iconify/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/error-state";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { PageHeader } from "@/components/page-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RoleBadge } from "@/components/user-shared";
import { TEAM_KEY, listTeam, removeMember } from "@/services/account";
import { useAuth } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { MemberDialog } from "./member-dialog";

/** Everyone who shares the inbox. Owners add, change and remove people here. */
export function TeamView() {
  const { user } = useAuth();
  const isOwner = user.role === "OWNER";
  const client = useQueryClient();
  const {
    data: team,
    isError,
    refetch,
  } = useQuery({ queryKey: TEAM_KEY, queryFn: listTeam });
  const [editing, setEditing] = useState<TUser | "new" | null>(null);
  const [removing, setRemoving] = useState<TUser | null>(null);

  const remove = useMutation({
    mutationFn: (person: TUser) => removeMember(person.id),
    onSuccess: (_answer, { fullName }) => {
      void client.invalidateQueries({ queryKey: TEAM_KEY });
      toast.success(`${fullName} was removed and signed out`);
    },
    onError: (error) => toast.error((error as unknown as TApiError).message),
  });

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="Team"
        description={
          isOwner
            ? "Everyone here answers chats from the same inbox."
            : "Everyone here answers chats from the same inbox. Only an owner can change the list."
        }
        actions={
          isOwner ? (
            <Button size="sm" onClick={() => setEditing("new")}>
              <Icon icon="lucide:user-plus" className="size-4" aria-hidden />
              Add someone
            </Button>
          ) : null
        }
      />

      <div className="bg-card overflow-hidden rounded-xl border">
        {isError ? (
          <ErrorState
            title="Couldn't load the team"
            description="Check your connection and try again."
            onRetry={() => void refetch()}
          />
        ) : !team ? (
          <div
            className="flex flex-col gap-4 p-4"
            aria-busy="true"
            aria-label="Loading the team"
          >
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : (
          <ul className="divide-y">
            {team.map((person) => (
              <li key={person.id} className="flex items-center gap-3 px-4 py-3">
                <ContactAvatar name={person.fullName} size={32} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">
                    {person.fullName}
                    {person.id === user.id ? (
                      <span className="text-subtle-foreground font-normal">
                        {" "}
                        (you)
                      </span>
                    ) : null}
                  </span>
                  <span className="text-muted-foreground truncate text-xs">
                    {person.email}
                  </span>
                </div>
                <RoleBadge role={person.role} />
                {isOwner ? (
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground size-8"
                      title="Edit"
                      aria-label={`Edit ${person.fullName}`}
                      onClick={() => setEditing(person)}
                    >
                      <Icon icon="lucide:pencil" className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive size-8"
                      title={
                        person.id === user.id
                          ? "You cannot remove yourself"
                          : "Remove"
                      }
                      aria-label={`Remove ${person.fullName}`}
                      disabled={person.id === user.id}
                      onClick={() => setRemoving(person)}
                    >
                      <Icon icon="lucide:trash-2" className="size-4" />
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {editing ? (
        <MemberDialog
          member={editing === "new" ? null : editing}
          isSelf={editing !== "new" && editing.id === user.id}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <AlertDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.fullName}?</AlertDialogTitle>
            <AlertDialogDescription>
              They are signed out at once and can no longer open the inbox.
              Their open chats go back to Unassigned, and the messages they sent
              stay.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => removing && remove.mutate(removing)}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
