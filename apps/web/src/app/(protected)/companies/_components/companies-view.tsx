"use client";

import type { TCompany } from "@palaloe/contracts";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PeopleOrCompanies } from "@/app/(protected)/contacts/_components/people-or-companies";
import { AddButton } from "@/components/add-button";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { SearchField } from "@/components/filters";
import { Icon } from "@/components/icon";
import { OpenRow, Pager, SkeletonRows } from "@/components/list";
import { Page } from "@/components/page";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSettled } from "@/hooks/use-settled";
import { t, tn } from "@/i18n";
import { useCompanies, useCompanyActions } from "@/services/companies";

export function CompaniesView() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const search = useSettled(text.trim());
  const { data, isLoading, isError, isFetching, refetch } = useCompanies({
    search,
    page,
    rows: 25,
  });
  const rows = data?.entries ?? [];
  const isEmpty = !isLoading && rows.length === 0;
  const open = ({ id }: Pick<TCompany, "id">) =>
    router.push(`/companies/${id}`);
  return (
    <Page
      // The one name for both lists, so that what switches them stays put.
      title={t("Contacts")}
      meta={<PeopleOrCompanies className="ml-1 h-7 max-md:hidden" />}
      count={search ? undefined : data?.totalData}
      busy={isFetching && !isLoading}
      actions={
        <AddButton onClick={() => setIsAdding(true)}>
          {t("New company")}
        </AddButton>
      }
      toolbar={
        <>
          {isEmpty && !search ? null : (
            <SearchField
              value={text}
              onChange={(next) => {
                setText(next);
                setPage(1);
              }}
              placeholder={t("Search companies")}
              label={t("Search companies")}
            />
          )}
          <PeopleOrCompanies className="md:hidden" />
        </>
      }
    >
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load the companies")}
          onRetry={() => void refetch()}
        />
      ) : isEmpty ? (
        search ? (
          <EmptyState
            icon={
              <Icon
                icon="solar:minimalistic-magnifier-x-bold-duotone"
                aria-hidden
              />
            }
            title={t("No companies match")}
            action={{
              label: t("Clear the search"),
              onClick: () => setText(""),
            }}
          />
        ) : (
          <EmptyState
            icon={<Icon icon="solar:buildings-2-bold-duotone" aria-hidden />}
            title={t("No companies yet")}
            action={{
              label: t("New company"),
              onClick: () => setIsAdding(true),
            }}
          />
        )
      ) : (
        <>
          <Table flush aria-busy={isFetching}>
            <TableHeader className="max-md:hidden">
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("Name")}</TableHead>
                <TableHead>{t("People")}</TableHead>
                <TableHead>{t("Website")}</TableHead>
                <TableHead>{t("Added")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <SkeletonRows
                  rows={8}
                  widths={["w-40", "w-10", "w-32", "w-14"]}
                />
              ) : (
                rows.map((company) => (
                  <OpenRow
                    key={company.id}
                    label={t("Open {name}", { name: company.name })}
                    onOpen={() => open(company)}
                  >
                    <TableCell className="max-w-72 max-md:w-full max-md:max-w-0 max-md:py-2.5">
                      <span className="flex items-center gap-2.5 max-md:gap-3">
                        <CompanyMark />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate font-medium max-md:text-base max-md:leading-6">
                            {company.name}
                          </span>
                          <span className="text-muted-foreground text-xs md:hidden">
                            {tn(company.contacts, "{n} person", "{n} people")}
                          </span>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="tabular-nums max-md:hidden">
                      {company.contacts || (
                        <span className="text-subtle-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-56 truncate max-md:hidden">
                      {company.website?.replace(/^https?:\/\//, "") ?? (
                        <span className="text-subtle-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground max-md:hidden">
                      <Time value={company.createdAt} />
                    </TableCell>
                  </OpenRow>
                ))
              )}
            </TableBody>
          </Table>
          <Pager
            page={page}
            pages={data?.totalPage ?? 1}
            total={data?.totalData ?? 0}
            noun="companies"
            disabled={isFetching}
            onPage={setPage}
          />
        </>
      )}
      <NewCompany
        isOpen={isAdding}
        onClose={() => setIsAdding(false)}
        onAdded={open}
      />
    </Page>
  );
}

export const CompanyMark = ({ large }: { large?: boolean }) => (
  <span
    aria-hidden
    className={
      large
        ? "bg-muted text-muted-foreground grid size-14 shrink-0 place-items-center rounded-2xl"
        : "bg-muted text-muted-foreground grid size-6 shrink-0 place-items-center rounded-md max-md:size-11 max-md:rounded-xl"
    }
  >
    <Icon
      icon="solar:buildings-2-linear"
      className={large ? "size-6" : "size-3.5 max-md:size-5"}
    />
  </span>
);

function NewCompany({
  isOpen,
  onClose,
  onAdded,
}: {
  isOpen: boolean;
  onClose: () => void;
  onAdded: (company: TCompany) => void;
}) {
  const { add } = useCompanyActions();
  const [name, setName] = useState("");
  const close = () => {
    setName("");
    onClose();
  };
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("New company")}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            add.mutate(
              { name: name.trim() },
              {
                onSuccess: (company) => {
                  close();
                  onAdded(company);
                },
              },
            );
          }}
        >
          <Input
            autoFocus
            autoComplete="off"
            aria-label={t("Name")}
            placeholder={t("Name")}
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <DialogFooter>
            <DialogCancel onClick={close} disabled={add.isPending} />
            <Button
              type="submit"
              size="sm"
              isLoading={add.isPending}
              disabled={!name.trim()}
            >
              {t("Add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
