"use client";

import { AddButton } from "@/components/add-button";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icon";
import { toast } from "sonner";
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
import { useContactChoice } from "@/services/channels";
import { useSortContact, useStages, useTags } from "@/services/labels";
import { PROXY_PREFIX, getParams } from "@/utils/api";

import { getContactById, useGetContacts, useOpenChat } from "../_api";
import type { ContactRow } from "../_types/contact";
import DialogContacts, { type IContactsRef } from "./dialogs";
import { ContactsTable } from "./table/contacts-table";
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
  const pathname = usePathname();
  const searchParams = useSearchParams();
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
  const openChat = useOpenChat();

  const [searchInput, setSearchInput] = useState<string>(
    () => searchParams.get("search") ?? searchValue,
  );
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
  const isFiltered =
    !!searchValue ||
    !!tagFilter ||
    !!stageFilter ||
    (!channel && categoryFilter !== "all");

  // Inbox links arrive as `?search=…&edit=<id>`: fold `search` into the list query, open the contact by id, then drop both.
  const handledLink = useRef<string | null>(null);
  useEffect(() => {
    const editId = searchParams.get("edit");
    const legacySearch = searchParams.get("search");
    if (!editId && legacySearch === null) return;
    const key = `${editId}|${legacySearch}`;
    if (handledLink.current === key) return;
    handledLink.current = key;

    const next = new URLSearchParams(searchParams.toString());
    next.delete("edit");
    next.delete("search");
    if (legacySearch) {
      next.set(
        "searchFilters",
        JSON.stringify(
          Object.fromEntries(SEARCH_KEYS.map((k) => [k, legacySearch])),
        ),
      );
      next.delete("page");
    }
    router.replace(`${pathname}${next.toString() ? `?${next}` : ""}`, {
      scroll: false,
    });

    if (editId) {
      getContactById(editId)
        .then((contact) => {
          if (contact) dialogRef.current?.openDialogEdit(contact);
          else toast.error("That contact no longer exists.");
        })
        .catch(() =>
          toast.error("Couldn't open that contact. It may have been deleted."),
        );
    }
  }, [searchParams, pathname, router]);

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

  const openAdd = () => dialogRef.current?.openDialogAdd();
  const openImport = () => dialogRef.current?.openDialogImport();
  const exportHref = `${PROXY_PREFIX}${apiUrl.crm.contactsExport}?${getParams(effectiveParams)}`;
  const isEmpty = !isLoading && rows.length === 0;

  return (
    <Page
      title="Contacts"
      count={isLoading || isFiltered ? undefined : totalData}
      busy={isFetching && !isLoading}
      actions={
        <>
          {totalData > 0 ? (
            // Everyone the filters match, not only this page.
            <Button asChild variant="ghost" size="sm" className="max-md:hidden">
              <a href={exportHref} download>
                Export
              </a>
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            className="max-md:hidden"
            onClick={openImport}
          >
            Import
          </Button>
          <span className="md:hidden">
            <RowMenu label="More">
              <DropdownMenuItem onSelect={openImport}>
                <Icon
                  icon="solar:download-minimalistic-linear"
                  className="size-4"
                  aria-hidden
                />
                Import
              </DropdownMenuItem>
              {totalData > 0 ? (
                <DropdownMenuItem asChild>
                  <a href={exportHref} download>
                    <Icon
                      icon="solar:upload-minimalistic-linear"
                      className="size-4"
                      aria-hidden
                    />
                    Export
                  </a>
                </DropdownMenuItem>
              ) : null}
            </RowMenu>
          </span>
          <AddButton onClick={openAdd}>Add contact</AddButton>
        </>
      }
      toolbar={
        isEmpty && !isFiltered ? null : (
          <>
            <SearchField
              value={searchInput}
              onChange={(value) => {
                setSearchInput(value);
                setSearch(value.trim());
              }}
              placeholder="Search contacts"
              label="Search contacts"
            />
            <Filters>
              <FilterMenu
                label="Stage"
                edit={{ href: "/labels", label: "Edit stages" }}
                value={stageFilter}
                onChange={(id) => setFilter("stage", id || undefined)}
                options={stages.map(({ id, name, colour }) => ({
                  value: id,
                  label: name,
                  mark: <Dot colour={colour} />,
                }))}
              />
              <FilterMenu
                label="Tag"
                edit={{ href: "/labels", label: "Edit tags" }}
                value={tagFilter}
                onChange={(name) => setFilter("tags", name || undefined)}
                options={tags.map(({ name, colour }) => ({
                  value: name,
                  label: name,
                  mark: <Dot colour={colour} />,
                }))}
              />
              {channel || choice.length === 0 ? null : (
                <FilterTabs
                  label="Channel"
                  value={categoryFilter}
                  onChange={(value) =>
                    setFilter("category", value === "all" ? undefined : value)
                  }
                  options={[
                    { value: "all" as const, label: "All" },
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
          title="Couldn't load contacts"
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
            title="No contacts match"
            action={{ label: "Clear filters", onClick: clearFilters }}
          />
        ) : (
          <EmptyState
            icon={
              <Icon icon="solar:users-group-rounded-bold-duotone" aria-hidden />
            }
            title="No contacts yet"
            action={{
              label: "Import",
              onClick: openImport,
            }}
          />
        )
      ) : (
        <>
          {isError ? (
            <RefreshFailed
              what="the contacts"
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
            onEdit={(c) => dialogRef.current?.openDialogEdit(c)}
            onDelete={(c) => dialogRef.current?.openDialogDelete(c)}
            onChat={(c) => openChat.mutate(c.id)}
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
        </>
      )}

      <DialogContacts
        ref={dialogRef}
        channel={channel}
        onChat={(c) => openChat.mutate(c.id)}
        onSaved={(id) => setHighlightId(id)}
        onDeleted={() => {
          if (rows.length === 1 && page > 1) setPage(page - 1);
        }}
      />
    </Page>
  );
}
