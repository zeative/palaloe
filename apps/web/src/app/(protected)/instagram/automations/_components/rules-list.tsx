"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { StatCard } from "@/components/analytics/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/utils/classname";
import { useDeleteRule, useUpdateRule } from "../_api";
import {
  type AutomationRule,
  type IgChannel,
  type RuleAction,
  type RuleTemplate,
  type RulesResponse,
  type TriggerType,
  TRIGGERS,
  describeRule,
  errorMessage,
  formatWib,
  nf,
  patchRules,
  rulesKey,
  triggerMeta,
} from "./rules-shared";

const COLUMNS = 5;

// The one write path for the on/off switch: flip in the cache, send, roll back on failure.
function useToggleRule(channelId: string) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useUpdateRule();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const key = rulesKey(channelId);

  const toggle = async (rule: AutomationRule, on: boolean) => {
    const name = describeRule(rule);
    const previous = rule.enabled;
    setPending((s) => new Set(s).add(rule.id));
    queryClient.setQueryData<RulesResponse>(key, (old) =>
      patchRules(old, rule.id, { enabled: on }),
    );
    await queryClient.cancelQueries({ queryKey: key });
    // Cancelling reverts an in-flight read to its pre-fetch data, so re-apply the flip.
    queryClient.setQueryData<RulesResponse>(key, (old) =>
      patchRules(old, rule.id, { enabled: on }),
    );
    try {
      await mutateAsync({ id: rule.id, enabled: on });
      toast.success(`${name} turned ${on ? "on" : "off"}`);
    } catch (err) {
      queryClient.setQueryData<RulesResponse>(key, (old) =>
        patchRules(old, rule.id, { enabled: previous }),
      );
      toast.error(
        `Couldn't turn ${on ? "on" : "off"} ${name}. It's back ${on ? "off" : "on"}.`,
        {
          description: errorMessage(err),
        },
      );
    } finally {
      setPending((s) => {
        const next = new Set(s);
        next.delete(rule.id);
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ["automation-rules"] });
    }
  };

  return { toggle, isPending: (id: string) => pending.has(id) };
}

function actionSummary(
  a: RuleAction,
  isComment: boolean,
  templates: RuleTemplate[],
  templatesLoaded: boolean,
) {
  switch (a.type) {
    case "SEND_TEXT":
      return {
        icon: "lucide:send",
        label: isComment ? "DMs the commenter" : "Replies",
        detail: a.text,
      };
    case "SEND_SNIPPET": {
      const t = templates.find((x) => x.id === a.templateId);
      return {
        icon: "lucide:layout-template",
        label: isComment ? "DMs a template" : "Replies with a template",
        detail: t
          ? t.displayName || t.name
          : templatesLoaded
            ? "Template no longer exists"
            : undefined,
      };
    }
    case "ADD_TAG":
      return { icon: "lucide:tag", label: "Tags the contact", detail: a.tag };
    case "HIDE_COMMENT":
      return { icon: "lucide:eye-off", label: "Hides the comment" };
    case "DELETE_COMMENT":
      return { icon: "lucide:trash-2", label: "Deletes the comment" };
    default:
      return { icon: "lucide:zap", label: String((a as RuleAction).type) };
  }
}

function TriggerCell({
  rule,
  onEdit,
}: {
  rule: AutomationRule;
  onEdit: () => void;
}) {
  const meta = triggerMeta(rule.trigger);
  const isComment = rule.trigger === "COMMENT";
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="bg-muted/50 text-muted-foreground mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border">
        <Icon icon={meta.icon} className="size-4" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <button
          type="button"
          onClick={onEdit}
          className="focus-visible:ring-ring w-fit max-w-full truncate rounded text-left font-medium hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {rule.keyword
            ? `"${rule.keyword}"`
            : isComment
              ? "Any comment"
              : meta.option}
        </button>
        <span className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs">
          <span>{meta.label}</span>
          {isComment ? (
            <>
              <span aria-hidden>·</span>
              {rule.postId ? (
                <a
                  href={`https://www.instagram.com/p/${encodeURIComponent(rule.postId)}/`}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-foreground inline-flex min-w-0 items-center gap-1 underline-offset-2 hover:underline"
                >
                  <Icon
                    icon="lucide:image"
                    className="size-3 shrink-0"
                    aria-hidden
                  />
                  <span className="truncate">One post ({rule.postId})</span>
                </a>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Icon
                    icon="lucide:layout-grid"
                    className="size-3 shrink-0"
                    aria-hidden
                  />
                  All posts
                </span>
              )}
            </>
          ) : null}
        </span>
      </div>
    </div>
  );
}

function ResponseCell({
  rule,
  templates,
  templatesLoaded,
}: {
  rule: AutomationRule;
  templates: RuleTemplate[];
  templatesLoaded: boolean;
}) {
  const isComment = rule.trigger === "COMMENT";
  const actions = rule.actions ?? [];
  const publicReply = rule.conditions?.publicReplyText;
  if (actions.length === 0)
    return <span className="text-muted-foreground text-xs">No action set</span>;
  return (
    <div className="flex max-w-md min-w-0 flex-col gap-1">
      {actions.map((a, i) => {
        const s = actionSummary(a, isComment, templates, templatesLoaded);
        return (
          <span key={i} className="flex min-w-0 items-center gap-1.5 text-sm">
            <Icon
              icon={s.icon}
              className="text-muted-foreground size-3.5 shrink-0"
              aria-hidden
            />
            <span className="shrink-0">{s.label}</span>
            {s.detail ? (
              <span className="text-muted-foreground min-w-0 truncate">
                · {s.detail}
              </span>
            ) : null}
          </span>
        );
      })}
      {isComment && publicReply ? (
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
          <Icon
            icon="lucide:message-circle-reply"
            className="size-3.5 shrink-0"
            aria-hidden
          />
          <span className="min-w-0 truncate">Public reply · {publicReply}</span>
        </span>
      ) : null}
    </div>
  );
}

function StatusCell({
  rule,
  pending,
  blocked,
  onToggle,
}: {
  rule: AutomationRule;
  pending: boolean;
  blocked: boolean;
  onToggle: (on: boolean) => void;
}) {
  const on = !!rule.enabled;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Switch
          checked={on}
          disabled={pending}
          onCheckedChange={onToggle}
          aria-label={`${describeRule(rule)} is ${on ? "on" : "off"}`}
        />
        <span className="inline-flex w-10 items-center gap-1 text-xs font-medium">
          {on ? "On" : "Off"}
        </span>
        <Icon
          icon="lucide:loader-2"
          className={cn(
            "text-muted-foreground size-3.5 animate-spin",
            !pending && "invisible",
          )}
          aria-hidden
        />
      </div>
      {on && blocked ? (
        <span className="text-warning inline-flex items-center gap-1 text-xs">
          <Icon
            icon="lucide:pause-circle"
            className="size-3.5 shrink-0"
            aria-hidden
          />
          Not running — comment automation is off
        </span>
      ) : null}
    </div>
  );
}

function RowActions({
  rule,
  onEdit,
  onDelete,
}: {
  rule: AutomationRule;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Actions for ${describeRule(rule)}`}
        >
          <Icon icon="lucide:more-horizontal" className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <Icon icon="lucide:pencil" className="size-4" aria-hidden />
          Edit
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={onDelete}
          className="text-destructive focus:text-destructive"
        >
          <Icon icon="lucide:trash-2" className="size-4" aria-hidden />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RowsSkeleton() {
  return Array.from({ length: 4 }).map((_, i) => (
    <TableRow key={i}>
      <TableCell>
        <div className="flex items-center gap-3">
          <Skeleton className="size-8 rounded-lg" />
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <Skeleton className="h-4 w-56" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-6 w-20" />
      </TableCell>
      <TableCell className="hidden lg:table-cell">
        <Skeleton className="h-4 w-28" />
      </TableCell>
      <TableCell>
        <Skeleton className="ml-auto size-8" />
      </TableCell>
    </TableRow>
  ));
}

export function CommentAutomationNotice({ channel }: { channel: IgChannel }) {
  return (
    <div
      className="border-warning/27 bg-warning/6 flex flex-col gap-3 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
      role="status"
    >
      <span className="flex items-start gap-2">
        <Icon
          icon="lucide:triangle-alert"
          className="text-warning mt-0.5 size-4 shrink-0"
          aria-hidden
        />
        <span>
          Comment automation is off for {channel.name}. Comment rules won&apos;t
          run until it&apos;s turned on in AI Configuration.
        </span>
      </span>
      <Button asChild variant="outline" size="sm" className="shrink-0">
        <Link href="/ai-configuration">
          Open AI Configuration
          <Icon icon="lucide:arrow-right" className="size-4" aria-hidden />
        </Link>
      </Button>
    </div>
  );
}

export function RulesList({
  channel,
  rules,
  isLoading,
  isError,
  isFetching,
  hasData,
  refetch,
  templates,
  templatesLoaded,
  highlightId,
  onCreate,
  onEdit,
}: {
  channel: IgChannel;
  rules: AutomationRule[];
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  hasData: boolean;
  refetch: () => void;
  templates: RuleTemplate[];
  templatesLoaded: boolean;
  highlightId: string | null;
  onCreate: () => void;
  onEdit: (rule: AutomationRule) => void;
}) {
  const queryClient = useQueryClient();
  const { toggle, isPending } = useToggleRule(channel.id);
  const deleteRule = useDeleteRule();
  const [deleteTarget, setDeleteTarget] = useState<AutomationRule | null>(null);
  const [search, setSearch] = useState("");
  const [triggerFilter, setTriggerFilter] = useState<"all" | TriggerType>(
    "all",
  );
  const [flash, setFlash] = useState<string | null>(highlightId);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2400);
    return () => clearTimeout(t);
  }, [flash]);

  const commentOff = channel.commentAutomationEnabled === false;

  const totals = useMemo(
    () => ({
      on: rules.filter((r) => r.enabled).length,
      comment: rules.filter((r) => r.trigger === "COMMENT").length,
      commentOn: rules.filter((r) => r.trigger === "COMMENT" && r.enabled)
        .length,
      dm: rules.filter((r) => r.trigger !== "COMMENT").length,
      dmOn: rules.filter((r) => r.trigger !== "COMMENT" && r.enabled).length,
    }),
    [rules],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rules.filter((r) => {
      if (triggerFilter !== "all" && r.trigger !== triggerFilter) return false;
      if (!q) return true;
      const haystack = [
        r.keyword,
        r.postId,
        r.conditions?.publicReplyText,
        ...(r.actions ?? []).flatMap((a) => [a.text, a.tag]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rules, search, triggerFilter]);

  const isFiltered = search.trim() !== "" || triggerFilter !== "all";

  const handleDelete = () => {
    if (!deleteTarget) return;
    const name = describeRule(deleteTarget);
    deleteRule.mutate(deleteTarget.id, {
      onSuccess: () => {
        toast.success(`${name} deleted`);
        setDeleteTarget(null);
        queryClient.invalidateQueries({ queryKey: ["automation-rules"] });
      },
      onError: (e) =>
        toast.error(`Couldn't delete ${name}.`, {
          description: errorMessage(e),
        }),
    });
  };

  if (isError && !hasData) {
    return (
      <div className="bg-card rounded-xl border shadow-sm">
        <ErrorState
          title="Couldn't load automations"
          description="The rules for this account didn't load. Try again."
          onRetry={refetch}
        />
      </div>
    );
  }

  if (!isLoading && rules.length === 0) {
    return (
      <div className="bg-card rounded-xl border shadow-sm">
        <EmptyState
          icon={<Icon icon="lucide:workflow" className="size-10" aria-hidden />}
          title="No automations yet"
          description="An automation watches for a keyword in a DM or a comment on a post, and replies for you."
          action={{ label: "New automation", onClick: onCreate }}
        />
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Rules on"
          icon="lucide:zap"
          value={totals.on}
          loading={isLoading}
          hint={`of ${nf.format(rules.length)} ${rules.length === 1 ? "rule" : "rules"} on this account`}
        />
        <StatCard
          label="Comment rules"
          icon="lucide:message-square-text"
          value={totals.comment}
          loading={isLoading}
          tone={commentOff && totals.commentOn > 0 ? "attention" : "default"}
          hint={
            commentOff && totals.commentOn > 0
              ? "paused — comment automation is off"
              : `${nf.format(totals.commentOn)} on`
          }
        />
        <StatCard
          label="DM rules"
          icon="lucide:send"
          value={totals.dm}
          loading={isLoading}
          hint={`${nf.format(totals.dmOn)} on · keyword, first message, fallback`}
        />
      </div>

      {commentOff && totals.comment > 0 ? (
        <CommentAutomationNotice channel={channel} />
      ) : null}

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
            placeholder="Search keyword or reply…"
            aria-label="Search automations"
            className="h-9 pl-9"
          />
        </div>
        <Select
          value={triggerFilter}
          onValueChange={(v) => setTriggerFilter(v as "all" | TriggerType)}
        >
          <SelectTrigger className="h-9 md:w-48" aria-label="Trigger">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All triggers</SelectItem>
            {TRIGGERS.map((t) => (
              <SelectItem key={t.value} value={t.value}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
      </div>

      {isError && hasData ? (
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
            Couldn&apos;t refresh automations — showing the last loaded list.
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={refetch}
            disabled={isFetching}
          >
            {isFetching ? "Retrying…" : "Retry"}
          </Button>
        </div>
      ) : null}

      <div
        className="bg-card overflow-hidden rounded-xl border shadow-sm"
        aria-busy={isFetching}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Trigger</TableHead>
              <TableHead className="hidden md:table-cell">Response</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">
                Updated (WIB)
              </TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <RowsSkeleton />
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={COLUMNS} className="py-14 text-center">
                  <div className="text-muted-foreground flex flex-col items-center gap-2">
                    <Icon
                      icon="lucide:search-x"
                      className="size-8"
                      aria-hidden
                    />
                    <span className="text-sm">
                      No automations match these filters.
                    </span>
                    {isFiltered ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSearch("");
                          setTriggerFilter("all");
                        }}
                      >
                        Clear filters
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((rule) => (
                <TableRow
                  key={rule.id}
                  className={cn(
                    "transition-colors duration-700",
                    flash === rule.id && "bg-primary/5",
                  )}
                >
                  <TableCell className="max-w-80">
                    <TriggerCell rule={rule} onEdit={() => onEdit(rule)} />
                    <div className="mt-2 pl-11 md:hidden">
                      <ResponseCell
                        rule={rule}
                        templates={templates}
                        templatesLoaded={templatesLoaded}
                      />
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <ResponseCell
                      rule={rule}
                      templates={templates}
                      templatesLoaded={templatesLoaded}
                    />
                  </TableCell>
                  <TableCell>
                    <StatusCell
                      rule={rule}
                      pending={isPending(rule.id)}
                      blocked={commentOff && rule.trigger === "COMMENT"}
                      onToggle={(on) => toggle(rule, on)}
                    />
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden text-sm tabular-nums lg:table-cell">
                    {formatWib(rule.updatedAt ?? rule.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <RowActions
                      rule={rule}
                      onEdit={() => onEdit(rule)}
                      onDelete={() => setDeleteTarget(rule)}
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {!isLoading && filtered.length > 0 ? (
        <p className="text-muted-foreground text-sm tabular-nums">
          {isFiltered ? `${nf.format(filtered.length)} of ` : ""}
          {nf.format(rules.length)}{" "}
          {rules.length === 1 ? "automation" : "automations"} · when several
          match, only the most specific one runs
        </p>
      ) : null}

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !deleteRule.isPending) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this automation?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{deleteTarget ? describeRule(deleteTarget) : ""}</strong>{" "}
              will be permanently deleted and stops replying right away. This
              can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteRule.isPending}>
              Keep automation
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              disabled={deleteRule.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteRule.isPending ? (
                <>
                  <Icon
                    icon="lucide:loader-2"
                    className="size-4 animate-spin"
                    aria-hidden
                  />
                  Deleting…
                </>
              ) : (
                "Delete automation"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
