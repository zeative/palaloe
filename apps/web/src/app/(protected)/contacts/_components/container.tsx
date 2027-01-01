"use client";

import { AddButton } from "@/components/add-button";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { apiUrl } from "@palaloe/contracts";
import { useQueryClient } from "@tanstack/react-query";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import {
  FilterMenu,
  Filters,
  FilterTabs,
  SearchField,
} from "@/components/filters";
import { Dot } from "@/components/labels";
import { Pager, RowMenu } from "@/components/list";
import { Page, RefreshFailed } from "@/components/page";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { PLATFORM_META } from "@/constants/platforms";
import { useListParams } from "@/hooks/use-list-params";
import { useSelection } from "@/hooks/use-selection";
import { useMay } from "@/stores/auth";
import { t } from "@/i18n";
import { useContactChoice } from "@/services/channels";
import { useTeam } from "@/components/inbox/handler";
import { useSortContact, useStages, useTags } from "@/services/labels";
import { PROXY_PREFIX, getParams } from "@/utils/api";

import { useGetContacts } from "../_api";
import type { ContactRow } from "../_types/contact";
import DialogContacts, { type IContactsRef } from "./dialogs";
import { PeopleOrCompanies } from "./people-or-companies";
import { ContactsTable } from "./table/contacts-table";
import { ContactsSelection } from "./contacts-selection";
import type { ContactCategoryFilter, ContactChannel } from "./contact-shared";

const SEARCH_KEYS = [
  "name",
  "noWhatsapp",
  "instagramUsername",
  "email",
  "category",
  "tags",
];

type ContactsPage = {
  content?: { entries?: ContactRow[]; totalData?: number; totalPage?: number };
};

export default function Container({
  channel,
}: { channel?: ContactChannel } = {}) {
  const queryClient = useQueryClient();
  const choice = useContactChoice();
  const router = useRouter();
  const team = useTeam();
  const dialogRef = useRef<IContactsRef>(null);

  const { params, setPage, setSearch, setFilter, update, searchValue } =
    useListParams({
      rows: 25,
      searchKeys: SEARCH_KEYS,
    });

  // Channel pages pin the category server-side instead of exposing the selector.
  const effectiveParams = useMemo(
    () =>
      channel
        ? {
            ...params,
            filters: { ...(params.filters ?? {}), category: channel },
          }
        : params,
    [channel, params],
  );

  const { data, isLoading, isError, isFetching, refetch } =
    useGetContacts(effectiveParams);
  const sortContact = useSortContact();
  const stages = useStages();
  const tags = useTags();

  const [searchInput, setSearchInput] = useState(searchValue);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const rows = useMemo<ContactRow[]>(
    () => (data as ContactsPage | undefined)?.content?.entries ?? [],
    [data],
  );
  const totalData = (data as ContactsPage | undefined)?.content?.totalData ?? 0;
  const totalPages = Math.max(
    1,
    (data as ContactsPage | undefined)?.content?.totalPage ?? 1,
  );
  const page = params.page || 1;

  const categoryFilter =
    (params.filters?.category as ContactCategoryFilter) || "all";
  const tagFilter = (params.filters?.tags as string) || "";
  const stageFilter = (params.filters?.stage as string) || "";
  const ownerFilter = (params.filters?.owner as string) || "";
  const isFiltered =
    !!searchValue ||
    !!tagFilter ||
    !!stageFilter ||
    !!ownerFilter ||
    (!channel && categoryFilter !== "all");

  useEffect(() => {
    if (!highlightId) return;
    const timer = setTimeout(() => setHighlightId(null), 2000);
    return () => clearTimeout(timer);
  }, [highlightId]);

  const clearFilters = () => {
    setSearchInput("");
    update({ searchFilters: undefined, filters: undefined });
  };

  // Its place in the list is seen at once, and taken back when it did not work.
  const moveTo = async (contact: ContactRow, stageId: string) => {
    await queryClient.cancelQueries({ queryKey: ["contacts"] });
    queryClient.setQueriesData<ContactsPage>(
      { queryKey: ["contacts"] },
      (old) =>
        old?.content?.entries
          ? {
              ...old,
              content: {
                ...old.content,
                entries: old.content.entries.map((e) =>
                  e.id === contact.id ? { ...e, stageId } : e,
                ),
              },
            }
          : old,
    );
    setHighlightId(contact.id);
    sortContact.mutate({ id: contact.id, stageId });
  };

  // On every page of what is listed now, and gone once that is another list.
  const mayChange = useMay()("contacts", "edit");
  const listQuery = getParams({ ...effectiveParams, page: undefined });
  const selection = useSelection(
    rows.map(({ id }) => id),
    { keeps: true },
  );
  const { clear } = selection;
  useEffect(clear, [listQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const openAdd = () => dialogRef.current?.openDialogAdd();
  const openImport = () => dialogRef.current?.openDialogImport();
  const exportHref = `${PROXY_PREFIX}${apiUrl.crm.contactsExport}?${getParams(effectiveParams)}`;
  const isEmpty = !isLoading && rows.length === 0;
  // Someone there has to write first, and is here then.
  const isByHand =
    channel !== "DISCORD" && channel !== "FACEBOOK" && channel !== "THREADS";

  return (
    <Page
      title={t("Contacts")}
      count={isLoading || isFiltered ? undefined : totalData}
      meta={
        channel ? null : (
          <PeopleOrCompanies className="ml-1 h-7 max-md:hidden" />
        )
      }
      busy={isFetching && !isLoading}
      actions={
        <>
          {totalData > 0 ? (
            // Everyone the filters match, not only this page.
            <Button asChild variant="ghost" size="sm" className="max-md:hidden">
              <a href={exportHref} download>
                {t("Export")}
              </a>
            </Button>
          ) : null}
          {isByHand ? (
            <Button
              variant="outline"
              size="sm"
              className="max-md:hidden"
              onClick={openImport}
            >
              {t("Import")}
            </Button>
          ) : null}
          {isByHand || totalData > 0 ? (
            <span className="md:hidden">
              <RowMenu label={t("More")}>
                {isByHand ? (
                  <DropdownMenuItem onSelect={openImport}>
                    <Icon
                      icon="solar:download-minimalistic-linear"
                      className="size-4"
                      aria-hidden
                    />
                    {t("Import")}
                  </DropdownMenuItem>
                ) : null}
                {totalData > 0 && mayChange ? (
                  <DropdownMenuItem onSelect={selection.start}>
                    <Icon
                      icon="solar:check-square-linear"
                      className="size-4"
                      aria-hidden
                    />
                    {t("Select")}
                  </DropdownMenuItem>
                ) : null}
                {totalData > 0 ? (
                  <DropdownMenuItem asChild>
                    <a href={exportHref} download>
                      <Icon
                        icon="solar:upload-minimalistic-linear"
                        className="size-4"
                        aria-hidden
                      />
                      {t("Export")}
                    </a>
                  </DropdownMenuItem>
                ) : null}
              </RowMenu>
            </span>
          ) : null}
          {isByHand ? (
            <AddButton onClick={openAdd}>{t("Add contact")}</AddButton>
          ) : null}
        </>
      }
      toolbar={
        isEmpty && !isFiltered ? (
          channel ? null : (
            <PeopleOrCompanies className="md:hidden" />
          )
        ) : (
          <>
            <SearchField
              value={searchInput}
              onChange={(value) => {
                setSearchInput(value);
                setSearch(value.trim());
              }}
              placeholder={t("Search contacts")}
              label={t("Search contacts")}
            />
            <Filters>
              {channel ? null : (
                <PeopleOrCompanies className="shrink-0 md:hidden" />
              )}
              <FilterMenu
                label={t("Stage")}
                edit={{ href: "/labels", label: t("Edit stages") }}
                value={stageFilter}
                onChange={(id) => setFilter("stage", id || undefined)}
                options={stages.map(({ id, name, colour }) => ({
                  value: id,
                  label: name,
                  mark: <Dot colour={colour} />,
                }))}
              />
              <FilterMenu
                label={t("Tag")}
                edit={{ href: "/labels", label: t("Edit tags") }}
                value={tagFilter}
                onChange={(name) => setFilter("tags", name || undefined)}
                options={tags.map(({ name, colour }) => ({
                  value: name,
                  label: name,
                  mark: <Dot colour={colour} />,
                }))}
              />
              {team.length > 1 ? (
                <FilterMenu
                  label={t("Owner")}
                  value={ownerFilter}
                  onChange={(id) => setFilter("owner", id || undefined)}
                  options={team.map(({ id, fullName }) => ({
                    value: id,
                    label: fullName,
                  }))}
                />
              ) : null}
              {channel || choice.length === 0 ? null : (
                <FilterTabs
                  label={t("Channel")}
                  value={categoryFilter}
                  onChange={(value) =>
                    setFilter("category", value === "all" ? undefined : value)
                  }
                  options={[
                    { value: "all" as const, label: t("All") },
                    ...choice.map((value) => ({
                      value,
                      label: PLATFORM_META[value].label,
                    })),
                  ]}
                />
              )}
            </Filters>
          </>
        )
      }
    >
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load contacts")}
          onRetry={() => void refetch()}
        />
      ) : isEmpty ? (
        isFiltered ? (
          <EmptyState
            icon={
              <Icon
                icon="solar:minimalistic-magnifier-x-bold-duotone"
                aria-hidden
              />
            }
            title={t("No contacts match")}
            action={{ label: t("Clear filters"), onClick: clearFilters }}
          />
        ) : (
          <EmptyState
            icon={
              <Icon icon="solar:users-group-rounded-bold-duotone" aria-hidden />
            }
            title={t("No contacts yet")}
            action={
              isByHand ? { label: t("Import"), onClick: openImport } : undefined
            }
          />
        )
      ) : (
        <>
          {isError ? (
            <RefreshFailed
              what={t("the contacts")}
              onRetry={() => void refetch()}
              retrying={isFetching}
            />
          ) : null}
          <ContactsTable
            rows={rows}
            channel={channel}
            loading={isLoading}
            busy={isFetching}
            highlightId={highlightId}
            selection={mayChange ? selection : undefined}
            onOpen={(c) => router.push(`/contacts/${c.id}`)}
            onDelete={(c) => dialogRef.current?.openDialogDelete(c)}
            onStage={(contact, stageId) => void moveTo(contact, stageId)}
          />
          <Pager
            page={page}
            pages={totalPages}
            total={totalData}
            noun="contacts"
            disabled={isFetching}
            onPage={setPage}
          />
          {selection.isOn ? (
            <ContactsSelection
              selection={selection}
              total={totalData}
              query={listQuery}
            />
          ) : null}
        </>
      )}

      <DialogContacts
        ref={dialogRef}
        channel={channel}
        onSaved={(id) => setHighlightId(id)}
        onDeleted={() => {
          if (rows.length === 1 && page > 1) setPage(page - 1);
        }}
      />
    </Page>
  );
}
