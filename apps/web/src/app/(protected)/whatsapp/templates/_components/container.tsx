"use client";

import { Icon } from "@iconify/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/classname";
import { useGetTemplates } from "@/services/templates";
import { useTemplateActions } from "./template-actions";
import {
  CATEGORY_LABEL,
  LANGUAGE_LABEL,
  STATUS_ORDER,
  StatusBadge,
  canSubmit,
  canSync,
  formatWib,
  isEditable,
  statusOf,
  type Template,
} from "./template-parts";

type Actions = ReturnType<typeof useTemplateActions>;

function TemplateCard({ t, actions }: { t: Template; actions: Actions }) {
  const href = `/whatsapp/templates/${t.id}`;
  const syncing = actions.syncingId === t.id;
  const submitting = actions.submittingId === t.id;
  const used = t._count?.broadcasts;

  return (
    <article className="bg-card focus-within:ring-ring hover:border-foreground/20 relative flex h-full flex-col rounded-xl border shadow-sm transition-colors focus-within:ring-2">
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            {/* The title link covers the card, so the whole card opens the template. */}
            <Link
              href={href}
              className="truncate text-sm font-semibold tracking-tight after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
            >
              {t.displayName || t.name}
            </Link>
            <code className="text-muted-foreground truncate text-xs">
              {t.name}
            </code>
          </div>
          <StatusBadge status={t.status} />
        </div>

        {t.bodyText ? (
          <p className="text-muted-foreground line-clamp-3 text-sm leading-relaxed whitespace-pre-line">
            {t.bodyText}
          </p>
        ) : (
          <p className="text-muted-foreground/70 text-sm italic">
            No body text
          </p>
        )}

        {t.status === "REJECTED" && t.metaRejectionReason ? (
          <p className="bg-destructive/5 text-destructive flex gap-1.5 rounded-md px-2.5 py-2 text-xs">
            <Icon
              icon="lucide:circle-alert"
              className="mt-px size-3.5 shrink-0"
              aria-hidden
            />
            <span className="line-clamp-2">{t.metaRejectionReason}</span>
          </p>
        ) : null}

        <div className="text-muted-foreground mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span>{CATEGORY_LABEL[t.category] ?? t.category}</span>
          <span>{LANGUAGE_LABEL[t.language] ?? t.language?.toUpperCase()}</span>
          {t.channel?.name ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <Icon
                icon="logos:whatsapp-icon"
                className="size-3 shrink-0"
                aria-hidden
              />
              <span className="truncate">{t.channel.name}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t px-5 py-2.5">
        <span className="text-muted-foreground text-xs tabular-nums">
          {used !== undefined
            ? `${used} ${used === 1 ? "campaign" : "campaigns"} · `
            : ""}
          {formatWib(t.createdAt)}
        </span>
        <div className="relative z-10 flex items-center gap-1">
          {canSubmit(t.status) ? (
            <Button
              variant="ghost"
              size="xs"
              className="h-7 px-2 text-xs"
              onClick={() => actions.askSubmit(t)}
              disabled={submitting}
            >
              <Icon
                icon={submitting ? "lucide:loader-2" : "lucide:send"}
                className={cn("size-3.5", submitting && "animate-spin")}
                aria-hidden
              />
              {submitting ? "Submitting…" : "Submit"}
            </Button>
          ) : canSync(t.status) ? (
            <Button
              variant="ghost"
              size="xs"
              className="h-7 px-2 text-xs"
              onClick={() => actions.runSync(t.id)}
              disabled={syncing}
            >
              <Icon
                icon="lucide:refresh-cw"
                className={cn("size-3.5", syncing && "animate-spin")}
                aria-hidden
              />
              {syncing ? "Syncing…" : "Sync status"}
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="xs"
                className="size-7 p-0"
                aria-label={`More actions for ${t.displayName || t.name}`}
              >
                <Icon icon="lucide:ellipsis" className="size-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem asChild>
                <Link href={href}>
                  <Icon icon="lucide:eye" className="size-4" aria-hidden />
                  Open
                </Link>
              </DropdownMenuItem>
              {isEditable(t.status) ? (
                <DropdownMenuItem asChild>
                  <Link href={`${href}/edit`}>
                    <Icon icon="lucide:pencil" className="size-4" aria-hidden />
                    Edit
                  </Link>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => actions.askDelete(t)}
              >
                <Icon icon="lucide:trash-2" className="size-4" aria-hidden />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </article>
  );
}

function CardSkeleton() {
  return (
    <div className="bg-card flex h-full flex-col rounded-xl border shadow-sm">
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
          <Skeleton className="h-5 w-16" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
        <Skeleton className="mt-auto h-3 w-1/2" />
      </div>
      <div className="flex items-center justify-between border-t px-5 py-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-5 w-16" />
      </div>
    </div>
  );
}

const GRID = "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3";

export default function TemplatesContainer() {
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const { data, isLoading, isError, isFetching, refetch } = useGetTemplates();
  const actions = useTemplateActions();

  // The endpoint returns every platform's templates; this page only owns WhatsApp ones.
  const templates = useMemo<Template[]>(() => {
    const list: Template[] = data?.content || (Array.isArray(data) ? data : []);
    return list.filter(
      (t) => !t.channel?.type || t.channel.type === "WHATSAPP",
    );
  }, [data]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of templates) c[t.status] = (c[t.status] ?? 0) + 1;
    return c;
  }, [templates]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter(
      (t) =>
        (status === "ALL" || t.status === status) &&
        (!q ||
          [t.displayName, t.name, t.bodyText].some(
            (v) => typeof v === "string" && v.toLowerCase().includes(q),
          )),
    );
  }, [templates, status, search]);

  const filtered = status !== "ALL" || !!search.trim();
  const clearFilters = () => {
    setStatus("ALL");
    setSearch("");
  };

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="Message Templates"
        description="WhatsApp message templates for campaigns. Meta must approve a template before it can be sent."
        actions={
          <Button asChild>
            <Link href="/whatsapp/templates/create">
              <Icon icon="lucide:plus" className="size-4" aria-hidden />
              New template
            </Link>
          </Button>
        }
        className="pb-0"
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-72">
          <Icon
            icon="lucide:search"
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or message…"
            aria-label="Search templates"
            className="h-9 pl-9"
          />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-9 md:w-48" aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">
              All statuses ({templates.length})
            </SelectItem>
            {STATUS_ORDER.map((s) => (
              <SelectItem key={s} value={s}>
                {statusOf(s).label} ({counts[s] ?? 0})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-3 md:ml-auto">
          {isFetching && !isLoading ? (
            <span
              className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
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
          {!isLoading && templates.length > 0 ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              {filtered
                ? `${visible.length} of ${templates.length}`
                : templates.length}{" "}
              {templates.length === 1 ? "template" : "templates"}
            </span>
          ) : null}
        </div>
      </div>

      {isError && data ? (
        <div
          className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          role="alert"
        >
          <span>
            Couldn&apos;t refresh templates. Showing the last loaded list.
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

      {isLoading ? (
        <div className={GRID} aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : isError && !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load templates"
            description="The template list didn't load. Check your connection and try again."
            onRetry={() => refetch()}
          />
        </div>
      ) : templates.length === 0 ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={
              <Icon
                icon="lucide:layout-template"
                className="size-10"
                aria-hidden
              />
            }
            title="No templates yet"
            description="WhatsApp only lets you message customers outside a 24-hour chat window with an approved template. Create your first one."
            action={{
              label: "New template",
              href: "/whatsapp/templates/create",
            }}
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={
              <Icon icon="lucide:search-x" className="size-10" aria-hidden />
            }
            title="No templates match"
            description="Nothing matches this search and status. Clear the filters to see every template."
            action={{ label: "Clear filters", onClick: clearFilters }}
          />
        </div>
      ) : (
        <div
          className={cn(
            GRID,
            "transition-opacity",
            isFetching && !isLoading && "opacity-70",
          )}
          aria-busy={isFetching}
        >
          {visible.map((t) => (
            <TemplateCard key={t.id} t={t} actions={actions} />
          ))}
        </div>
      )}

      {actions.dialogs}
    </section>
  );
}
