"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import type { ContactLabel } from "@/components/contact-label-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useListParams } from "@/hooks/use-list-params";
import { exportToCSV } from "@/utils/export";
import { cn } from "@/utils/classname";

import {
  getContactById,
  getContactsForExport,
  useGetContacts,
  useUpdateContact,
} from "../_api";
import type { ContactRow } from "../_types/contact";
import DialogContacts, { type IContactsRef } from "./dialogs";
import { ContactsTable } from "./table/contacts-table";
import {
  CONTACT_LABELS,
  ChannelLogo,
  channelTitle,
  nf,
  type ContactCategoryFilter,
  type ContactChannel,
} from "./contact-shared";

const SEARCH_KEYS = [
  "name",
  "noWhatsapp",
  "instagramUsername",
  "email",
  "category",
  "tags",
];
const ROWS_OPTIONS = [10, 20, 50, 100];

type ContactsPage = {
  content?: { entries?: ContactRow[]; totalData?: number; totalPage?: number };
};

export default function Container({
  channel,
}: { channel?: ContactChannel } = {}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const dialogRef = useRef<IContactsRef>(null);

  const {
    params,
    setPage,
    setRows,
    setSearch,
    setFilter,
    update,
    searchValue,
  } = useListParams({
    rows: 10,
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

  const [searchInput, setSearchInput] = useState<string>(
    () => searchParams.get("search") ?? searchValue,
  );
  const [tagInput, setTagInput] = useState<string>(
    (params.filters?.tags as string) || "",
  );
  const [isExporting, setIsExporting] = useState(false);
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
  const rowsPerPage = params.rows || 10;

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

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const contacts: ContactRow[] =
        await getContactsForExport(effectiveParams);
      if (!contacts?.length) {
        toast.error("No contacts to export with these filters.");
        return;
      }
      exportToCSV(
        contacts.map((c) => ({
          name: c.name,
          category: c.category || "",
          no_whatsapp: c.noWhatsapp || "",
          instagram_username: c.instagramUsername || "",
          email: c.email || "",
          tags: c.tags ? c.tags.join(",") : "",
        })),
        `contacts-export-${format(new Date(), "yyyyMMdd-HHmm")}`,
      );
      toast.success(`Exported ${nf.format(contacts.length)} contacts`);
    } catch {
      toast.error("Couldn't export contacts. Try again.");
    } finally {
      setIsExporting(false);
    }
  };

  // Optimistic: the stage is fully known client-side, so the badge moves on select and rolls back on failure.
  const handleUpdateLabel = async (
    contact: ContactRow,
    label: ContactLabel,
  ) => {
    const nextName =
      CONTACT_LABELS.find((l) => l.value === label)?.label ?? label;
    const prevName =
      CONTACT_LABELS.find((l) => l.value === contact.label)?.label ??
      "its previous stage";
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
        onSuccess: () => toast.success(`${who} moved to ${nextName}`),
        onError: () => {
          snapshot.forEach(([key, value]) =>
            queryClient.setQueryData(key, value),
          );
          toast.error(
            `Couldn't move ${who} to ${nextName}. It's back to ${prevName}.`,
          );
        },
        onSettled: () =>
          queryClient.invalidateQueries({ queryKey: ["contacts"] }),
      },
    );
  };

  const title = channel ? `${channelTitle(channel)} Contacts` : "Contacts";
  const description =
    channel === "INSTAGRAM"
      ? "People who message or comment on your Instagram, with their lifecycle stage and tags."
      : channel === "WHATSAPP"
        ? "People who message your WhatsApp number, with their lifecycle stage and tags."
        : "Everyone you talk to on WhatsApp and Instagram, with their lifecycle stage and tags.";

  const firstRow = totalData === 0 ? 0 : (page - 1) * rowsPerPage + 1;
  const lastRow = Math.min(page * rowsPerPage, totalData);

  const empty = isFiltered ? (
    <EmptyState
      icon={<Icon icon="lucide:search-x" className="size-10" aria-hidden />}
      title="No contacts match these filters"
      description="Try a different name, number or tag, or clear the filters to see everyone."
      action={{ label: "Clear filters", onClick: clearFilters }}
    />
  ) : (
    <EmptyState
      icon={
        channel ? (
          <ChannelLogo category={channel} className="size-10" />
        ) : (
          <Icon icon="lucide:users-round" className="size-10" aria-hidden />
        )
      }
      title={
        channel ? `No ${channelTitle(channel)} contacts yet` : "No contacts yet"
      }
      description={
        channel === "INSTAGRAM"
          ? "Contacts appear here when someone messages or comments on your Instagram. You can also add or import them."
          : channel === "WHATSAPP"
            ? "Contacts appear here when someone messages your WhatsApp number. You can also add or import them."
            : "Contacts appear here when someone messages you on WhatsApp or Instagram. You can also add or import them."
      }
      action={{
        label: "Add contact",
        onClick: () => dialogRef.current?.openDialogAdd(),
      }}
    />
  );

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title={title}
        description={description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={handleExport}
              disabled={isExporting || isLoading || totalData === 0}
              title="Exports every contact matching the current filters"
            >
              <Icon
                icon={isExporting ? "lucide:loader-2" : "lucide:download"}
                className={cn("size-4", isExporting && "animate-spin")}
                aria-hidden
              />
              {isExporting ? "Exporting…" : "Export"}
            </Button>
            <Button
              variant="outline"
              onClick={() => dialogRef.current?.openDialogImport()}
            >
              <Icon icon="lucide:upload" className="size-4" aria-hidden />
              Import
            </Button>
            <Button onClick={() => dialogRef.current?.openDialogAdd()}>
              <Icon icon="lucide:plus" className="size-4" aria-hidden />
              Add contact
            </Button>
          </div>
        }
        className="pb-0"
      />

      {isError && !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load contacts"
            description="The contact list didn't load. Check your connection and try again."
            onRetry={() => refetch()}
          />
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
            <div className="relative md:w-72">
              <Icon
                icon="lucide:search"
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                aria-hidden
              />
              <Input
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setSearch(e.target.value.trim());
                }}
                placeholder={
                  channel === "INSTAGRAM"
                    ? "Search name, username or email…"
                    : "Search name, number or email…"
                }
                aria-label="Search contacts"
                className="h-9 pl-9"
              />
            </div>
            {!channel ? (
              <Select
                value={categoryFilter}
                onValueChange={(value) =>
                  setFilter("category", value === "all" ? undefined : value)
                }
              >
                <SelectTrigger className="h-9 md:w-44" aria-label="Channel">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All channels</SelectItem>
                  <SelectItem value="WHATSAPP">
                    <span className="inline-flex items-center gap-2">
                      <ChannelLogo category="WHATSAPP" />
                      WhatsApp
                    </span>
                  </SelectItem>
                  <SelectItem value="INSTAGRAM">
                    <span className="inline-flex items-center gap-2">
                      <ChannelLogo category="INSTAGRAM" />
                      Instagram
                    </span>
                  </SelectItem>
                </SelectContent>
              </Select>
            ) : null}
            <div className="relative md:w-48">
              <Icon
                icon="lucide:tag"
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                aria-hidden
              />
              <Input
                value={tagInput}
                onChange={(e) => onTagChange(e.target.value)}
                placeholder="Exact tag…"
                aria-label="Filter by tag (exact match)"
                className="h-9 pl-9"
              />
            </div>
            {isFiltered ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="w-fit"
              >
                <Icon icon="lucide:x" className="size-4" aria-hidden />
                Clear filters
              </Button>
            ) : null}
            {isFetching && !isLoading ? (
              <span
                className="text-muted-foreground inline-flex items-center gap-1.5 text-xs md:ml-auto"
                role="status"
              >
                <Icon
                  icon="lucide:loader-2"
                  className="size-3.5 animate-spin"
                  aria-hidden
                />
                Updating…
              </span>
            ) : null}
          </div>

          {isError && data ? (
            <div
              className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
              role="alert"
            >
              <span className="inline-flex items-center gap-2">
                <Icon
                  icon="lucide:alert-circle"
                  className="text-destructive size-4 shrink-0"
                  aria-hidden
                />
                Couldn&apos;t refresh contacts — showing the last loaded list.
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isFetching}
              >
                {isFetching ? "Retrying…" : "Retry"}
              </Button>
            </div>
          ) : null}

          <div
            className={cn(
              "bg-card overflow-hidden rounded-xl border shadow-sm transition-opacity",
              isFetching && !isLoading && "opacity-70",
            )}
          >
            <ContactsTable
              rows={rows}
              channel={channel}
              loading={isLoading}
              busy={isFetching}
              highlightId={highlightId}
              onEdit={(c) => dialogRef.current?.openDialogEdit(c)}
              onDelete={(c) => dialogRef.current?.openDialogDelete(c)}
              onUpdateLabel={handleUpdateLabel}
              empty={empty}
            />

            {!isLoading && totalData > 0 ? (
              <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="text-muted-foreground tabular-nums">
                  {nf.format(firstRow)}–{nf.format(lastRow)} of{" "}
                  {nf.format(totalData)}{" "}
                  {totalData === 1 ? "contact" : "contacts"}
                </span>
                <div className="flex items-center gap-3">
                  <div className="hidden items-center gap-2 sm:flex">
                    <span
                      className="text-muted-foreground text-xs"
                      id="contacts-rows-label"
                    >
                      Rows
                    </span>
                    <Select
                      value={String(rowsPerPage)}
                      onValueChange={(v) => setRows(Number(v))}
                    >
                      <SelectTrigger
                        className="h-8 w-18"
                        aria-labelledby="contacts-rows-label"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent side="top">
                        {(ROWS_OPTIONS.includes(rowsPerPage)
                          ? ROWS_OPTIONS
                          : [...ROWS_OPTIONS, rowsPerPage].sort((a, b) => a - b)
                        ).map((n) => (
                          <SelectItem key={n} value={String(n)}>
                            {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1 || isFetching}
                      onClick={() => setPage(page - 1)}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages || isFetching}
                      onClick={() => setPage(page + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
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
    </section>
  );
}
