"use client";

import type { TCompany } from "@palaloe/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { RowMenu } from "@/components/list";
import { Page } from "@/components/page";
import { DealsOf, useAddDeal } from "@/components/records/deals";
import { Fact } from "@/components/records/fact";
import { AddField, FieldRows } from "@/components/records/field-rows";
import { InlineText } from "@/components/records/inline";
import {
  Part,
  RecordColumns,
  RecordSkeleton,
} from "@/components/records/record-page";
import { Timeline } from "@/components/records/timeline";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { inWords, t } from "@/i18n";
import { useCompany, useCompanyActions } from "@/services/companies";
import { usePeopleOf } from "@/services/contacts";
import { useCanEdit, useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { CompanyMark } from "./companies-view";

const BACK = inWords(() => ({ href: "/companies", label: t("Companies") }));

export function CompanyPage({ id }: { id: string }) {
  const { data: company, isLoading, error, refetch } = useCompany(id);
  if (company) return <Company company={company} />;
  if (isLoading) return <RecordSkeleton back={BACK()} title={t("Company")} />;
  return (
    <Page back={BACK()} title={t("Company")}>
      {(error as TApiError | null)?.status === 404 ? (
        <EmptyState
          icon={<Icon icon="solar:buildings-2-bold-duotone" aria-hidden />}
          title={t("This company is gone")}
          action={{ label: t("All companies"), href: BACK().href }}
        />
      ) : (
        <ErrorState
          title={t("Couldn't load this company")}
          onRetry={() => void refetch()}
        />
      )}
    </Page>
  );
}

function Company({ company }: { company: TCompany }) {
  const router = useRouter();
  const canEdit = useCanEdit();
  const may = useMay();
  const { change, remove } = useCompanyActions();
  const deal = useAddDeal({ companyId: company.id });
  const [isDeleting, setIsDeleting] = useState(false);
  const { id, name } = company;
  const save = (changes: Omit<Parameters<typeof change.mutate>[0], "id">) =>
    change.mutate({ id, ...changes });

  return (
    <Page
      back={BACK()}
      title={name}
      actions={
        <RowMenu label={t("More actions")}>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => setIsDeleting(true)}
          >
            <Icon
              icon="solar:trash-bin-minimalistic-linear"
              className="size-4"
              aria-hidden
            />
            {t("Delete")}
          </DropdownMenuItem>
        </RowMenu>
      }
    >
      <RecordColumns
        head={
          <div className="flex items-center gap-4">
            <CompanyMark large />
            <InlineText
              label={t("Name")}
              value={name}
              required
              max={120}
              readOnly={!canEdit}
              onSave={(next) => next && save({ name: next })}
              className="font-display touch:text-[1.625rem] -ml-2 field-sizing-content h-9! w-auto max-w-full min-w-40 text-[1.625rem] leading-9 font-bold tracking-[-0.03em]"
            />
          </div>
        }
        facts={
          <>
            <Part>
              <dl className="flex flex-col gap-1">
                <Fact label={t("Website")}>
                  <InlineText
                    label={t("Website")}
                    value={company.website}
                    readOnly={!canEdit}
                    onSave={(website) => save({ website })}
                  />
                </Fact>
                <Fact label={t("Phone")}>
                  <InlineText
                    label={t("Phone")}
                    inputMode="tel"
                    max={40}
                    value={company.phone}
                    readOnly={!canEdit}
                    onSave={(phone) => save({ phone })}
                    className="tabular-nums"
                  />
                </Fact>
                <Fact label={t("Address")}>
                  <InlineText
                    label={t("Address")}
                    max={500}
                    value={company.address}
                    readOnly={!canEdit}
                    onSave={(address) => save({ address })}
                  />
                </Fact>
                <FieldRows
                  subject="company"
                  values={company.fields}
                  disabled={!canEdit}
                  onChange={(fields) => save({ fields })}
                />
                <AddField />
              </dl>
            </Part>
            {company.contacts > 0 ? (
              <Part title={t("People")} count={company.contacts}>
                <People companyId={id} />
              </Part>
            ) : null}
            {may("deals") ? (
              <Part title={t("Deals")} action={deal.button}>
                <DealsOf companyId={id} />
                {deal.dialog}
              </Part>
            ) : null}
          </>
        }
      >
        <Timeline subject="company" id={id} />
      </RecordColumns>
      <ConfirmDialog
        open={isDeleting}
        onOpenChange={setIsDeleting}
        title={t("Delete {name}?", { name })}
        description={t("Its notes go with it. Its people and deals stay.")}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={async () => {
          await remove.mutateAsync(id);
          router.push(BACK().href);
        }}
      />
    </Page>
  );
}

function People({ companyId }: { companyId: string }) {
  const { data } = usePeopleOf(companyId);
  return (
    <ul className="-mx-2 flex flex-col">
      {data?.entries.map(({ id, name, avatarUrl }) => (
        <li key={id}>
          <Link
            href={`/contacts/${id}`}
            prefetch={false}
            className="hover:bg-accent focus-visible:ring-ring/50 touch:h-12 flex h-9 items-center gap-2.5 rounded-lg px-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
          >
            <ContactAvatar name={name} src={avatarUrl} size={24} />
            <span className="truncate">{name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
