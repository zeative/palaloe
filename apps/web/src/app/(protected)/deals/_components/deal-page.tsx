"use client";

import type { TDeal } from "@palaloe/contracts";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { Page } from "@/components/page";
import { DealState, LostDialog, StagePath } from "@/components/records/deals";
import { DayPicker } from "@/components/records/due";
import { Fact, OpenRecord } from "@/components/records/fact";
import { AddField, FieldRows } from "@/components/records/field-rows";
import { InlineNumber, InlineText } from "@/components/records/inline";
import { PersonPicker } from "@/components/records/person-picker";
import {
  CompanyPicker,
  ContactPicker,
} from "@/components/records/record-picker";
import {
  Part,
  RecordColumns,
  RecordSkeleton,
} from "@/components/records/record-page";
import { TasksOf } from "@/components/records/tasks";
import { Timeline } from "@/components/records/timeline";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useCurrency, useDeal, useDealActions } from "@/services/deals";
import { useCanEdit, useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { symbolOf } from "@/utils/format";

const BACK = { href: "/deals", label: "Deals" };

export function DealPage({ id }: { id: string }) {
  const { data: deal, isLoading, error, refetch } = useDeal(id);
  if (deal) return <Deal deal={deal} />;
  if (isLoading) return <RecordSkeleton back={BACK} title="Deal" />;
  return (
    <Page back={BACK} title="Deal">
      {(error as TApiError | null)?.status === 404 ? (
        <EmptyState
          icon={<Icon icon="solar:hand-money-bold-duotone" aria-hidden />}
          title="This deal is gone"
          action={{ label: "All deals", href: BACK.href }}
        />
      ) : (
        <ErrorState
          title="Couldn't load this deal"
          onRetry={() => void refetch()}
        />
      )}
    </Page>
  );
}

function Deal({ deal }: { deal: TDeal }) {
  const router = useRouter();
  const canEdit = useCanEdit();
  const may = useMay();
  const currency = useCurrency();
  const { change, remove } = useDealActions();
  const [isLosing, setIsLosing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const { id, name, status } = deal;
  const isOpen = status === "open";
  const save = (changes: Omit<Parameters<typeof change.mutate>[0], "id">) =>
    change.mutate({ id, ...changes });

  return (
    <Page
      back={BACK}
      title={name}
      actions={
        <>
          {isOpen ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsLosing(true)}
              >
                Lost
              </Button>
              <Button size="sm" onClick={() => save({ status: "won" })}>
                <Icon icon="solar:cup-star-linear" aria-hidden />
                Won
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => save({ status: "open" })}
            >
              Reopen
            </Button>
          )}
          <RowMenu label="More actions">
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setIsDeleting(true)}
            >
              <Icon
                icon="solar:trash-bin-minimalistic-linear"
                className="size-4"
                aria-hidden
              />
              Delete
            </DropdownMenuItem>
          </RowMenu>
        </>
      }
    >
      <RecordColumns
        head={
          <div className="flex flex-col gap-4">
            <div className="flex flex-col">
              <InlineText
                label="Name"
                value={name}
                required
                max={120}
                readOnly={!canEdit}
                onSave={(next) => next && save({ name: next })}
                className="font-display touch:text-[1.625rem] -ml-2 field-sizing-content h-9! w-auto max-w-[calc(100%+1rem)] min-w-40 self-start text-[1.625rem] leading-9 font-bold tracking-[-0.03em]"
              />
              <span className="flex items-center gap-2">
                <InlineNumber
                  label="Amount"
                  unit={symbolOf(currency)}
                  value={deal.amount}
                  placeholder="Add an amount"
                  readOnly={!canEdit}
                  onSave={(amount) => save({ amount })}
                  className="text-muted-foreground touch:text-lg -ml-2 field-sizing-content h-8! w-auto min-w-32 text-lg"
                />
              </span>
            </div>
            {isOpen ? (
              <StagePath
                deal={deal}
                disabled={!canEdit}
                onChange={(stageId) => save({ stageId })}
              />
            ) : (
              <p className="flex flex-wrap items-center gap-x-2 text-sm">
                <DealState deal={deal} className="font-semibold" />
                <Time value={deal.closedAt} className="text-muted-foreground" />
                {deal.lostReason ? (
                  <span className="text-muted-foreground">
                    · {deal.lostReason}
                  </span>
                ) : null}
              </p>
            )}
          </div>
        }
        facts={
          <>
            <Part>
              <dl className="flex flex-col gap-1">
                <Fact label="Contact">
                  <ContactPicker
                    value={deal.contact}
                    disabled={!canEdit}
                    onChange={(contact) =>
                      save({ contactId: contact?.id ?? null })
                    }
                  />
                  {deal.contact ? (
                    <OpenRecord href={`/contacts/${deal.contact.id}`} />
                  ) : null}
                </Fact>
                <Fact label="Company">
                  <CompanyPicker
                    value={deal.company}
                    disabled={!canEdit}
                    onChange={(company) =>
                      save({ companyId: company?.id ?? null })
                    }
                  />
                  {deal.company ? (
                    <OpenRecord href={`/companies/${deal.company.id}`} />
                  ) : null}
                </Fact>
                <Fact label="Owner">
                  <PersonPicker
                    label="Owner"
                    value={deal.ownerId}
                    disabled={!canEdit}
                    onChange={(ownerId) => save({ ownerId })}
                  />
                </Fact>
                <Fact label="Close by">
                  <DayPicker
                    label="Close by"
                    value={deal.closeOn}
                    disabled={!canEdit}
                    onChange={(closeOn) => save({ closeOn })}
                  />
                </Fact>
                <FieldRows
                  subject="deal"
                  values={deal.fields}
                  disabled={!canEdit}
                  onChange={(fields) => save({ fields })}
                />
                <AddField />
              </dl>
            </Part>
            {may("tasks") ? (
              <Part title="Tasks">
                <TasksOf dealId={id} />
              </Part>
            ) : null}
          </>
        }
      >
        <Timeline subject="deal" id={id} about={{ dealId: id }} />
      </RecordColumns>
      <LostDialog
        deal={isLosing ? deal : null}
        onClose={() => setIsLosing(false)}
        onLost={(changes) => change.mutate(changes)}
      />
      <ConfirmDialog
        open={isDeleting}
        onOpenChange={setIsDeleting}
        title={`Delete ${name}?`}
        description="Its tasks and notes go with it."
        confirmLabel="Delete"
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={async () => {
          await remove.mutateAsync(deal);
          router.push(BACK.href);
        }}
      />
    </Page>
  );
}
