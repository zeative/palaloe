"use client";

import { CRM_BULK_MAX, type TCrmBulkContactsRequest } from "@palaloe/contracts";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useTeam } from "@/components/inbox/handler";
import { BarButton, SelectionBar, SortMenus } from "@/components/selection-bar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TSelection } from "@/hooks/use-selection";
import { t, tn } from "@/i18n";
import { useChangeMany } from "@/services/contacts";
import { useAuth } from "@/stores/auth";
import { nf } from "@/utils/format";

/** One thing done with many contacts: the chosen ones, or all that the list is of. */
export function ContactsSelection({
  selection,
  total,
  query,
}: {
  selection: TSelection;
  total: number;
  /** What the list was asked with. */
  query: string;
}) {
  const { user } = useAuth();
  const team = useTeam();
  const change = useChangeMany();
  const { isEveryone } = selection;
  const [isDeleting, setIsDeleting] = useState(false);
  const count = isEveryone ? total : selection.chosen.length;

  const apply = (wanted: TCrmBulkContactsRequest["change"]) =>
    change.mutate(
      {
        query,
        count,
        change: wanted,
        ...(isEveryone ? {} : { ids: [...selection.chosen] }),
      },
      {
        onSuccess: ({ count: done }) => {
          const isDeleted = "isDeleted" in wanted;
          toast.success(
            isDeleted
              ? tn(done, "{n} contact deleted", "{n} contacts deleted")
              : done > 0
                ? tn(done, "{n} contact changed", "{n} contacts changed")
                : t("They were like that already"),
          );
          setIsDeleting(false);
          if (isDeleted) selection.clear();
        },
      },
    );

  return (
    <>
      <div className="pointer-events-none sticky bottom-[calc(var(--tab-bar)+0.75rem)] z-20 flex justify-center px-2 pt-3">
        <SelectionBar
          count={count}
          onClear={selection.clear}
          isBusy={change.isPending}
          more={
            isEveryone ||
            total <= selection.chosen.length ||
            total > CRM_BULK_MAX
              ? undefined
              : {
                  label: t("All {n}", { n: nf.format(total) }),
                  onClick: selection.takeEveryone,
                }
          }
          className="pointer-events-auto"
        >
          <SortMenus onSort={apply} />
          {team.length > 1 ? (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <BarButton
                  icon="solar:users-group-rounded-linear"
                  label={t("Owner")}
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="max-h-80 w-48 overflow-y-auto"
              >
                {[{ id: null, fullName: t("Nobody yet") }, ...team].map(
                  (one) => (
                    <DropdownMenuItem
                      key={one.id ?? ""}
                      onSelect={() => apply({ ownerId: one.id })}
                    >
                      <span className="truncate">
                        {one.id === user.id
                          ? t("{name} (you)", { name: one.fullName })
                          : one.fullName}
                      </span>
                    </DropdownMenuItem>
                  ),
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <BarButton
            icon="solar:trash-bin-minimalistic-linear"
            label={t("Delete")}
            isDanger
            onClick={() => setIsDeleting(true)}
          />
        </SelectionBar>
      </div>
      <ConfirmDialog
        open={isDeleting}
        onOpenChange={(open) => !change.isPending && setIsDeleting(open)}
        title={tn(count, "Delete {n} contact?", "Delete {n} contacts?")}
        description={t(
          "Their chats, notes and tasks go with them. Their deals stay.",
        )}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={change.isPending}
        onConfirm={() => apply({ isDeleted: true })}
      />
    </>
  );
}
