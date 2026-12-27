"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icon";
import { toast } from "sonner";
import { apiUrl } from "@palaloe/contracts";
import { useQueryClient } from "@tanstack/react-query";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import {
  contactLabelName,
  type ContactLabel,
} from "@/components/contact-label-badge";
import { FilterTabs, SearchField } from "@/components/filters";
import { Pager } from "@/components/list";
import { Page, RefreshFailed } from "@/components/page";
import { Button } from "@/components/ui/button";
import { PLATFORM_META } from "@/constants/platforms";
import { useListParams } from "@/hooks/use-list-params";
import { useContactChoice } from "@/services/channels";
import { PROXY_PREFIX, getParams } from "@/utils/api";

import {
  getContactById,
  useGetContacts,
  useOpenChat,
  useUpdateContact,
} from "../_api";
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
  const updateContact = useUpdateContact();
  const openChat = useOpenChat();

  const [searchInput, setSearchInput] = useState<string>(
    () => searchParams.get("search") ?? searchValue,
  );
  const [tagInput, setTagInput] = useState<string>(
    (params.filters?.tags as string) || "",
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
  const isFiltered =
    !!searchValue || !!tagFilter || (!channel && categoryFilter !== "all");

  // Debounced in the handler, not an effect, so browser back/forward can't be overwritten by a stale input.
  const tagTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTagChange = (value: string) => {
    setTagInput(value);
    if (tagTimer.current) clearTimeout(tagTimer.current);
    tagTimer.current = setTimeout(
      () => setFilter("tags", value.trim() || undefined),
      350,
    );
  };
  useEffect(
    () => () => {
      if (tagTimer.current) clearTimeout(tagTimer.current);
    },
    [],
  );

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
    if (tagTimer.current) clearTimeout(tagTimer.current);
    setSearchInput("");
    setTagInput("");
    update({ searchFilters: undefined, filters: undefined });
  };

  // Optimistic: the stage is fully known client-side, so the badge moves on select and rolls back on failure.
  const handleUpdateLabel = async (
    contact: ContactRow,
    label: ContactLabel,
  ) => {
    const nextName = contactLabelName(label);
    const who = contact.name || "Contact";

    await queryClient.cancelQueries({ queryKey: ["contacts"] });
    const snapshot = queryClient.getQueriesData<ContactsPage>({
      queryKey: ["contacts"],
    });
    queryClient.setQueriesData<ContactsPage>(
      { queryKey: ["contacts"] },
      (old) =>
        old?.content?.entries
          ? {
              ...old,
              content: {
                ...old.content,
                entries: old.content.entries.map((e) =>
                  e.id === contact.id ? { ...e, label } : e,
                ),
              },
            }
          : old,
    );
    setHighlightId(contact.id);

    updateContact.mutate(
      { id: contact.id, label },
      {
        onError: () => {
          snapshot.forEach(([key, value]) =>
            queryClient.setQueryData(key, value),
          );
          toast.error(`Couldn't move ${who} to ${nextName}`);
        },
        onSettled: () =>
          queryClient.invalidateQueries({ queryKey: ["contacts"] }),
      },
    );
  };

  const openAdd = () => dialogRef.current?.openDialogAdd();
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
            <Button asChild variant="ghost" size="sm" className="max-sm:hidden">
              <a
                href={`${PROXY_PREFIX}${apiUrl.crm.contactsExport}?${getParams(effectiveParams)}`}
                download
              >
                Export
              </a>
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={() => dialogRef.current?.openDialogImport()}
          >
            Import
          </Button>
          <Button size="sm" onClick={openAdd}>
            <Icon icon="solar:add-linear" aria-hidden />
            Add contact
          </Button>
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
            <SearchField
              value={tagInput}
              onChange={onTagChange}
              icon="solar:tag-linear"
              shortcut={false}
              placeholder="Tag"
              label="Filter by an exact tag"
              className="w-36"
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
            description="Whoever writes to you shows up here. Bring in the ones you have already."
            action={{
              label: "Import",
              onClick: () => dialogRef.current?.openDialogImport(),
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
            onUpdateLabel={handleUpdateLabel}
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
        onSaved={(id) => setHighlightId(id)}
        onDeleted={() => {
          if (rows.length === 1 && page > 1) setPage(page - 1);
        }}
      />
    </Page>
  );
}
