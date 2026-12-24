"use client";

import { Icon } from "@iconify/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useGetChannels } from "@/app/(protected)/accounts/_api";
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
  ReadyBadge,
  formatWib,
  isInstagramTemplate,
  type Template,
} from "./template-parts";

type Actions = ReturnType<typeof useTemplateActions>;
type Channel = { id: string; name: string; type: string };

const MEDIA_LABEL: Record<string, { label: string; icon: string }> = {
  IMAGE: { label: "Image", icon: "lucide:image" },
  VIDEO: { label: "Video", icon: "lucide:video" },
};

function TemplateCard({ t, actions }: { t: Template; actions: Actions }) {
  const href = `/instagram/templates/${t.id}`;
  const used = t._count?.broadcasts;
  const media = t.headerType ? MEDIA_LABEL[t.headerType] : undefined;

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
          <ReadyBadge />
        </div>

        {t.bodyText ? (
          <p className="text-muted-foreground line-clamp-3 text-sm leading-relaxed whitespace-pre-line">
            {t.bodyText}
          </p>
        ) : (
          <p className="text-muted-foreground/70 text-sm italic">
            No message text
          </p>
        )}

        <div className="text-muted-foreground mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {media ? (
            <span className="inline-flex items-center gap-1">
              <Icon icon={media.icon} className="size-3" aria-hidden />
              {media.label}
            </span>
          ) : null}
          {t.channel?.name ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <Icon
                icon="brand:instagram"
                className="size-3 shrink-0"
                aria-hidden
              />
              <span className="truncate">{t.channel.name}</span>
            </span>
          ) : (
            <span>No account</span>
          )}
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
              <DropdownMenuItem asChild>
                <Link href={`${href}/edit`}>
                  <Icon icon="lucide:pencil" className="size-4" aria-hidden />
                  Edit
                </Link>
              </DropdownMenuItem>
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
        <Skeleton className="size-7" />
      </div>
    </div>
  );
}

const GRID = "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3";

export default function TemplatesContainer() {
  const [account, setAccount] = useState("ALL");
  const [search, setSearch] = useState("");
  const { data, isLoading, isError, isFetching, refetch } = useGetTemplates();
  const { data: channelsData } = useGetChannels({ rows: 100 });
  const actions = useTemplateActions();

  const accounts = useMemo<Channel[]>(
    () =>
      (channelsData?.content?.entries || []).filter(
        (c: Channel) => c.type === "INSTAGRAM",
      ),
    [channelsData],
  );

  // The endpoint returns every platform's templates; this page only owns Instagram ones.
  const templates = useMemo<Template[]>(() => {
    const list: Template[] = data?.content || (Array.isArray(data) ? data : []);
    return list.filter(isInstagramTemplate);
  }, [data]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter(
      (t) =>
        (account === "ALL" || t.channelId === account) &&
        (!q ||
          [t.displayName, t.name, t.bodyText].some(
            (v) => typeof v === "string" && v.toLowerCase().includes(q),
          )),
    );
  }, [templates, account, search]);

  const filtered = account !== "ALL" || !!search.trim();
  const clearFilters = () => {
    setAccount("ALL");
    setSearch("");
  };

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="Message Templates"
        description="Reusable Instagram DMs for campaigns and automations. They're ready to send as soon as they're saved."
        actions={
          <Button asChild>
            <Link href="/instagram/templates/create">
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
        {accounts.length > 1 ? (
          <Select value={account} onValueChange={setAccount}>
            <SelectTrigger
              className="h-9 md:w-52"
              aria-label="Instagram account"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All accounts</SelectItem>
              {accounts.map((ch) => (
                <SelectItem key={ch.id} value={ch.id}>
                  <Icon
                    icon="brand:instagram"
                    className="size-3.5"
                    aria-hidden
                  />
                  {ch.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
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
            description="Templates let campaigns and automations send the same Instagram DM to many customers. Create your first one."
            action={{
              label: "New template",
              href: "/instagram/templates/create",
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
            description="Nothing matches these filters. Clear them to see every template."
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
