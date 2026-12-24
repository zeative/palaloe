"use client";

import type {
  TCrmContactLabel,
  TCrmCreateBroadcastRequest,
} from "@palaloe/contracts";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Icon } from "@iconify/react";
import { PageHeader } from "@/components/page-header";
import { BackLink } from "@/components/analytics/back-link";
import { SectionCard } from "@/components/analytics/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useGetChannels } from "@/app/(protected)/accounts/_api";
import { useGetTemplates } from "@/services/templates";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { useCreateBroadcast, usePreviewContacts } from "@/services/campaigns";
import {
  InstagramChannel,
  formatWib,
  nf,
  useNow,
} from "../_components/campaign-shared";

type Channel = { id: string; name: string; type: string };
type Template = {
  id: string;
  name: string;
  displayName: string;
  category?: string;
  status?: string;
  bodyText?: string;
  bodyVariables?: string[];
  channelId?: string;
  headerType?: string | null;
  headerMediaUrl?: string | null;
};
type FilterPreview = {
  count: number;
  inWindowCount?: number;
  audience?: { total: number; reachable: number; skipped: number };
  preview?: { id: string; name: string }[];
};

const STEPS = [
  { id: 1, label: "Message", hint: "Name, account and template" },
  { id: 2, label: "Audience", hint: "Variables and recipients" },
  { id: 3, label: "Schedule & review", hint: "When it sends" },
];

const LABEL_OPTIONS = [
  { value: "NEW_LEAD", label: "New lead" },
  { value: "IN_CONTACT", label: "In contact" },
  { value: "FOLLOW_UP", label: "Follow up" },
  { value: "WON", label: "Won" },
  { value: "LOST", label: "Lost" },
  { value: "NOT_ELIGIBLE", label: "Not eligible" },
];

const VARIABLE_SOURCES = [
  { value: "{{contact.name}}", label: "Contact name" },
  { value: "{{contact.email}}", label: "Contact email" },
];

function unwrap<T>(data: unknown): T | undefined {
  if (!data || typeof data !== "object") return undefined;
  return ("content" in data ? (data as { content: T }).content : data) as T;
}

// The picker is labelled WIB, so read its value as +07:00 whatever the browser's timezone is.
const wibToDate = (local: string) => new Date(`${local}:00+07:00`);

function Stepper({ step, onGo }: { step: number; onGo: (id: number) => void }) {
  return (
    <nav aria-label="Campaign steps">
      <ol className="bg-card grid grid-cols-3 gap-2 rounded-xl border p-2 shadow-sm">
        {STEPS.map((s) => {
          const done = step > s.id;
          const current = step === s.id;
          return (
            <li key={s.id}>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onGo(s.id)}
                disabled={!done}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "h-auto w-full justify-start gap-3 px-3 py-2 text-left disabled:opacity-100",
                  current && "bg-muted",
                  !done && !current && "text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
                    done && "border-primary bg-primary text-primary-foreground",
                    current && "border-primary text-primary",
                  )}
                >
                  {done ? (
                    <Icon
                      icon="lucide:check"
                      className="size-3.5"
                      aria-label="Done"
                    />
                  ) : (
                    s.id
                  )}
                </span>
                <span className="hidden min-w-0 flex-col sm:flex">
                  <span className="truncate text-sm font-medium">
                    {s.label}
                  </span>
                  <span className="text-muted-foreground truncate text-xs font-normal">
                    {done ? "Done · edit" : current ? s.hint : "Up next"}
                  </span>
                </span>
              </Button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  );
}

function InlineAlert({
  children,
  onRetry,
}: {
  children: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div
      className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm"
      role="alert"
    >
      <span className="inline-flex items-center gap-2">
        <Icon
          icon="lucide:alert-circle"
          className="text-destructive size-4 shrink-0"
          aria-hidden
        />
        {children}
      </span>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

function SummaryRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="min-w-0 text-sm font-medium">{children}</dd>
    </div>
  );
}

const Missing = ({ children }: { children: ReactNode }) => (
  <span className="text-muted-foreground font-normal">{children}</span>
);

/** How the DM lands in the recipient's inbox: optional media first, then the text as its own bubble. */
function DmPreview({
  template,
  account,
}: {
  template: Template;
  account?: string;
}) {
  const [mediaFailed, setMediaFailed] = useState(false);
  const media =
    template.headerMediaUrl &&
    (template.headerType === "IMAGE" || template.headerType === "VIDEO")
      ? template.headerMediaUrl
      : null;
  return (
    <div className="bg-muted/30 flex flex-col gap-2 rounded-lg border p-3">
      <InstagramChannel
        name={account ?? "Your account"}
        className="text-xs font-medium"
      />
      {media ? (
        <div className="bg-muted flex aspect-4/3 w-3/4 items-center justify-center overflow-hidden rounded-2xl">
          {template.headerType === "IMAGE" && !mediaFailed ? (
            // eslint-disable-next-line @next/next/no-img-element -- remote template media from an arbitrary host
            <img
              src={media}
              alt="Template image"
              className="size-full object-cover"
              onError={() => setMediaFailed(true)}
            />
          ) : (
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
              <Icon
                icon={
                  template.headerType === "VIDEO"
                    ? "lucide:video"
                    : "lucide:image"
                }
                className="size-4"
                aria-hidden
              />
              {template.headerType === "VIDEO"
                ? "Video attached"
                : "Image attached"}
            </span>
          )}
        </div>
      ) : null}
      {template.bodyText ? (
        <p className="bg-background line-clamp-8 w-fit max-w-[90%] rounded-2xl rounded-tl-md px-3 py-2 text-xs leading-relaxed font-normal whitespace-pre-wrap shadow-xs">
          {template.bodyText}
        </p>
      ) : null}
    </div>
  );
}

export default function CreateBroadcastPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const createBroadcast = useCreateBroadcast();

  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    name: "",
    channelId: "",
    templateId: "",
    filterLabels: [] as TCrmContactLabel[],
    filterTags: "",
    variableMapping: {} as Record<string, string>,
    scheduledAt: "",
  });

  const channelsQuery = useGetChannels({ rows: 100 });
  const channels = (
    unwrap<{ entries?: Channel[] }>(channelsQuery.data)?.entries ?? []
  ).filter((c) => c.type === "INSTAGRAM");
  const selectedChannel = channels.find((c) => c.id === form.channelId);

  const templatesQuery = useGetTemplates();
  const allTemplates = (unwrap<Template[]>(templatesQuery.data) ?? []).filter(
    (t) => !!form.channelId && t.channelId === form.channelId,
  );
  const selectedTemplate = allTemplates.find((t) => t.id === form.templateId);
  const variables = selectedTemplate?.bodyVariables ?? [];
  const unmapped = variables.filter((v) => !form.variableMapping[v]).length;

  const previewParams = form.channelId
    ? {
        channelId: form.channelId,
        filterLabels:
          form.filterLabels.length > 0
            ? form.filterLabels.join(",")
            : undefined,
        filterTags: form.filterTags || undefined,
      }
    : undefined;

  const previewQuery = usePreviewContacts(previewParams);
  const filterPreview = unwrap<FilterPreview>(previewQuery.data);
  const count = filterPreview?.count;
  const reachable =
    filterPreview?.audience?.reachable ?? filterPreview?.inWindowCount;
  const outside =
    count !== undefined && reachable !== undefined
      ? Math.max(0, count - reachable)
      : undefined;
  const countPending = previewQuery.isFetching;

  const parsedSchedule = form.scheduledAt ? wibToDate(form.scheduledAt) : null;
  const scheduledDate =
    parsedSchedule && !Number.isNaN(parsedSchedule.getTime())
      ? parsedSchedule
      : null;
  const now = useNow();
  const scheduleInPast = !!scheduledDate && scheduledDate.getTime() < now;

  const canNextFromStep1 =
    !!form.name.trim() && !!form.channelId && !!form.templateId;

  const handleSubmit = () => {
    if (!form.name) return toast.error("Campaign name is required");
    if (!form.channelId) return toast.error("Instagram account is required");
    if (!form.templateId) return toast.error("Template is required");

    const payload: TCrmCreateBroadcastRequest = {
      name: form.name,
      channelId: form.channelId,
      templateId: form.templateId,
      variableMapping: form.variableMapping,
      filterLabels: form.filterLabels,
      filterTags: form.filterTags
        ? form.filterTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [],
    };
    if (scheduledDate) payload.scheduledAt = scheduledDate;

    createBroadcast.mutate(payload, {
      onSuccess: (res) => {
        toast.success(
          "Campaign created as a draft. Start it when you're ready.",
        );
        queryClient.invalidateQueries({ queryKey: ["broadcasts"] });
        router.push(`/instagram/campaigns/${unwrap<{ id: string }>(res)?.id}`);
      },
      onError: (e) =>
        toast.error(getError(e).message || "Couldn't create the campaign."),
    });
  };

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        breadcrumbs={<BackLink href="/instagram/campaigns" label="Campaigns" />}
        title="New campaign"
        description="Send a template as an Instagram DM to your contacts. It's saved as a draft until you start it."
        className="pb-0"
      />

      <Stepper step={step} onGo={setStep} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          {step === 1 ? (
            <>
              <SectionCard
                title="Campaign"
                description="Only your team sees the name"
              >
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <Field label="Campaign name" htmlFor="campaign-name">
                    <Input
                      id="campaign-name"
                      value={form.name}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, name: e.target.value }))
                      }
                      placeholder="e.g. Ramadan promo 2026"
                    />
                  </Field>
                  <Field label="Instagram account" htmlFor="campaign-channel">
                    <Select
                      value={form.channelId}
                      onValueChange={(v) =>
                        setForm((f) => ({ ...f, channelId: v, templateId: "" }))
                      }
                      disabled={
                        channelsQuery.isLoading || channels.length === 0
                      }
                    >
                      <SelectTrigger id="campaign-channel" className="h-10">
                        <SelectValue
                          placeholder={
                            channelsQuery.isLoading
                              ? "Loading accounts…"
                              : "Select an account"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {channels.map((ch) => (
                          <SelectItem key={ch.id} value={ch.id}>
                            <InstagramChannel name={ch.name} />
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {channelsQuery.isError ? (
                      <InlineAlert onRetry={() => channelsQuery.refetch()}>
                        Couldn&apos;t load Instagram accounts.
                      </InlineAlert>
                    ) : !channelsQuery.isLoading && channels.length === 0 ? (
                      <p className="text-muted-foreground text-xs">
                        No Instagram account is connected.{" "}
                        <Link
                          href="/accounts"
                          className="text-foreground font-medium underline underline-offset-4"
                        >
                          Connect one in Accounts
                        </Link>
                      </p>
                    ) : null}
                  </Field>
                </div>
              </SectionCard>

              <SectionCard
                title="Template"
                description={
                  form.channelId
                    ? "Pick the DM to send"
                    : "Pick an Instagram account first"
                }
                action={
                  <Button asChild variant="ghost" size="sm">
                    <Link href="/instagram/templates/create">
                      <Icon icon="lucide:plus" className="size-4" aria-hidden />
                      New template
                    </Link>
                  </Button>
                }
              >
                {!form.channelId ? (
                  <p className="text-muted-foreground text-sm">
                    Templates belong to an account, so they appear once you pick
                    one above.
                  </p>
                ) : templatesQuery.isLoading ? (
                  <div className="flex flex-col gap-3" aria-busy="true">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div
                        key={i}
                        className="flex flex-col gap-2 rounded-lg border p-4"
                      >
                        <Skeleton className="h-4 w-48" />
                        <Skeleton className="h-3 w-32" />
                        <Skeleton className="h-3 w-full" />
                      </div>
                    ))}
                  </div>
                ) : templatesQuery.isError ? (
                  <InlineAlert onRetry={() => templatesQuery.refetch()}>
                    Couldn&apos;t load templates.
                  </InlineAlert>
                ) : allTemplates.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-8 text-center">
                    <Icon
                      icon="lucide:layout-template"
                      className="text-muted-foreground size-8"
                      aria-hidden
                    />
                    <p className="text-sm font-medium">
                      No templates for this account yet
                    </p>
                    <p className="text-muted-foreground max-w-sm text-sm">
                      Create one for this account. It can be used here right
                      away.
                    </p>
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="mt-1"
                    >
                      <Link href="/instagram/templates/create">
                        Create a template
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <RadioGroup
                    value={form.templateId}
                    onValueChange={(templateId) =>
                      setForm((f) => ({ ...f, templateId }))
                    }
                    aria-label="Template"
                    className="gap-3"
                  >
                    {allTemplates.map((t) => {
                      const selected = form.templateId === t.id;
                      return (
                        <label
                          key={t.id}
                          htmlFor={`template-${t.id}`}
                          className={cn(
                            "hover:bg-muted/40 flex cursor-pointer gap-3 rounded-lg border p-4 transition-colors",
                            selected && "border-primary bg-primary/5",
                          )}
                        >
                          <RadioGroupItem
                            id={`template-${t.id}`}
                            value={t.id}
                            className="mt-0.5"
                          />
                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium">
                                {t.displayName}
                              </span>
                              {t.category ? (
                                <Badge
                                  variant="secondary"
                                  className="font-medium capitalize"
                                >
                                  {t.category.toLowerCase()}
                                </Badge>
                              ) : null}
                              {t.headerMediaUrl &&
                              (t.headerType === "IMAGE" ||
                                t.headerType === "VIDEO") ? (
                                <Badge
                                  variant="outline"
                                  className="font-medium"
                                >
                                  <Icon
                                    icon={
                                      t.headerType === "VIDEO"
                                        ? "lucide:video"
                                        : "lucide:image"
                                    }
                                    className="size-3"
                                    aria-hidden
                                  />
                                  {t.headerType === "VIDEO" ? "Video" : "Image"}
                                </Badge>
                              ) : null}
                            </div>
                            <code className="text-muted-foreground text-xs">
                              {t.name}
                            </code>
                            {t.bodyText ? (
                              <p className="text-muted-foreground line-clamp-2 text-sm">
                                {t.bodyText}
                              </p>
                            ) : null}
                          </div>
                        </label>
                      );
                    })}
                  </RadioGroup>
                )}
              </SectionCard>
            </>
          ) : null}

          {step === 2 ? (
            <>
              {variables.length > 0 ? (
                <SectionCard
                  title="Variables"
                  description="Fill each placeholder in the template per recipient"
                  action={
                    unmapped > 0 ? (
                      <span className="text-warning inline-flex items-center gap-1 text-xs">
                        <Icon
                          icon="lucide:alert-triangle"
                          className="size-3.5"
                          aria-hidden
                        />
                        {unmapped} not mapped
                      </span>
                    ) : (
                      <span className="text-success inline-flex items-center gap-1 text-xs">
                        <Icon
                          icon="lucide:check"
                          className="size-3.5"
                          aria-hidden
                        />
                        All mapped
                      </span>
                    )
                  }
                >
                  <div className="flex flex-col gap-3">
                    {variables.map((v) => (
                      <div
                        key={v}
                        className="grid grid-cols-[5rem_auto_1fr] items-center gap-3"
                      >
                        <Label
                          htmlFor={`var-${v}`}
                          className="bg-muted rounded-md px-2 py-1.5 text-center font-mono text-xs"
                        >
                          {`{{${v}}}`}
                        </Label>
                        <Icon
                          icon="lucide:arrow-right"
                          className="text-muted-foreground size-4"
                          aria-hidden
                        />
                        <Select
                          value={form.variableMapping[v] || ""}
                          onValueChange={(val) =>
                            setForm((f) => ({
                              ...f,
                              variableMapping: {
                                ...f.variableMapping,
                                [v]: val,
                              },
                            }))
                          }
                        >
                          <SelectTrigger id={`var-${v}`} className="h-10">
                            <SelectValue placeholder="Choose contact data" />
                          </SelectTrigger>
                          <SelectContent>
                            {VARIABLE_SOURCES.map((s) => (
                              <SelectItem key={s.value} value={s.value}>
                                {s.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </SectionCard>
              ) : null}

              <SectionCard
                title="Recipients"
                description="Filter your Instagram contacts"
              >
                <div className="flex flex-col gap-6">
                  <Field
                    label="Labels"
                    hint="Leave all off to include every label."
                  >
                    <ToggleGroup
                      type="multiple"
                      variant="outline"
                      size="sm"
                      value={form.filterLabels}
                      onValueChange={(labels) =>
                        setForm((f) => ({
                          ...f,
                          filterLabels: labels as TCrmContactLabel[],
                        }))
                      }
                      className="flex-wrap justify-start"
                      aria-label="Labels"
                    >
                      {LABEL_OPTIONS.map((l) => (
                        <ToggleGroupItem
                          key={l.value}
                          value={l.value}
                          className="gap-1.5 px-3 text-xs"
                        >
                          {(form.filterLabels as string[]).includes(l.value) ? (
                            <Icon
                              icon="lucide:check"
                              className="size-3.5"
                              aria-hidden
                            />
                          ) : null}
                          {l.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </Field>

                  <Field
                    label="Tags"
                    htmlFor="tags"
                    hint="Comma-separated, e.g. vip, premium."
                  >
                    <Input
                      id="tags"
                      value={form.filterTags}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, filterTags: e.target.value }))
                      }
                      placeholder="vip, premium"
                    />
                  </Field>

                  <div
                    className="bg-muted/30 flex flex-col gap-3 rounded-lg border p-4"
                    aria-live="polite"
                    aria-busy={previewQuery.isFetching}
                  >
                    {previewQuery.isError && !filterPreview ? (
                      <InlineAlert onRetry={() => previewQuery.refetch()}>
                        Couldn&apos;t count matching contacts.
                      </InlineAlert>
                    ) : !filterPreview ? (
                      <div className="flex flex-col gap-2">
                        <Skeleton className="h-5 w-44" />
                        <Skeleton className="h-3 w-60" />
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Icon
                            icon="lucide:users"
                            className="text-muted-foreground size-4"
                            aria-hidden
                          />
                          <span
                            className={cn(
                              "text-sm font-semibold tabular-nums transition-opacity",
                              previewQuery.isFetching && "opacity-60",
                            )}
                          >
                            {nf.format(filterPreview.count ?? 0)} contacts match
                          </span>
                          {previewQuery.isFetching ? (
                            <span
                              className="text-muted-foreground inline-flex items-center gap-1 text-xs"
                              role="status"
                            >
                              <Icon
                                icon="lucide:loader-2"
                                className="size-3 animate-spin"
                                aria-hidden
                              />
                              Updating…
                            </span>
                          ) : null}
                        </div>
                        {reachable !== undefined && filterPreview.count > 0 ? (
                          <div className="flex flex-col gap-1 text-xs">
                            <span className="text-success inline-flex items-center gap-1.5">
                              <Icon
                                icon="lucide:message-circle"
                                className="size-3.5"
                                aria-hidden
                              />
                              <span className="font-medium tabular-nums">
                                {nf.format(reachable)} reachable right now
                              </span>
                              <span className="text-muted-foreground">
                                · messaged you in the last 24 hours
                              </span>
                            </span>
                            {outside ? (
                              <span className="text-warning inline-flex items-center gap-1.5">
                                <Icon
                                  icon="lucide:skip-forward"
                                  className="size-3.5"
                                  aria-hidden
                                />
                                <span className="tabular-nums">
                                  {nf.format(outside)} outside the window would
                                  be skipped
                                </span>
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        {filterPreview.preview?.length ? (
                          <ul className="flex flex-col gap-1">
                            {filterPreview.preview.slice(0, 5).map((c) => (
                              <li
                                key={c.id}
                                className="text-muted-foreground flex items-center gap-2 text-xs"
                              >
                                <Icon
                                  icon="lucide:user"
                                  className="size-3"
                                  aria-hidden
                                />
                                <span className="text-foreground">
                                  {c.name}
                                </span>
                              </li>
                            ))}
                            {filterPreview.count > 5 ? (
                              <li className="text-muted-foreground text-xs">
                                and {nf.format(filterPreview.count - 5)} more
                              </li>
                            ) : null}
                          </ul>
                        ) : filterPreview.count === 0 ? (
                          <p className="text-muted-foreground text-xs">
                            Nobody matches. Loosen the filters to reach someone.
                          </p>
                        ) : null}
                      </>
                    )}
                  </div>

                  <div className="bg-muted/30 text-muted-foreground flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs">
                    <Icon
                      icon="lucide:info"
                      className="mt-0.5 size-4 shrink-0"
                      aria-hidden
                    />
                    <p>
                      Instagram only allows a DM to someone who messaged this
                      account in the last 24 hours. Everyone matching is added
                      to the campaign, and the window is checked again as each
                      DM goes out.
                    </p>
                  </div>
                </div>
              </SectionCard>
            </>
          ) : null}

          {step === 3 ? (
            <SectionCard
              title="Send time"
              description="Optional. Leave empty to send as soon as you start the campaign"
            >
              <div className="flex flex-col gap-4">
                <Field
                  label="Date and time (WIB)"
                  htmlFor="scheduledAt"
                  hint="A scheduled campaign still has to be started. Once started, it waits until this time before sending."
                >
                  <div className="flex gap-2">
                    <Input
                      id="scheduledAt"
                      type="datetime-local"
                      value={form.scheduledAt}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, scheduledAt: e.target.value }))
                      }
                      className="h-10 sm:w-64"
                    />
                    {form.scheduledAt ? (
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setForm((f) => ({ ...f, scheduledAt: "" }))
                        }
                      >
                        Clear
                      </Button>
                    ) : null}
                  </div>
                </Field>
                {scheduleInPast ? (
                  <p className="text-warning inline-flex items-center gap-1.5 text-xs">
                    <Icon
                      icon="lucide:alert-triangle"
                      className="size-3.5"
                      aria-hidden
                    />
                    This time has passed, so it will send as soon as it&apos;s
                    started.
                  </p>
                ) : scheduledDate ? (
                  <p className="text-warning inline-flex items-center gap-1.5 text-xs">
                    <Icon
                      icon="lucide:clock-alert"
                      className="size-3.5"
                      aria-hidden
                    />
                    The 24-hour window is checked at send time, so a later time
                    can reach fewer people than today&apos;s count.
                  </p>
                ) : null}
                <div className="bg-muted/30 text-muted-foreground flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs">
                  <Icon
                    icon="lucide:gauge"
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden
                  />
                  <p>
                    DMs go out roughly one per second
                    {count
                      ? `, so about ${nf.format(Math.max(1, Math.ceil(count / 60)))} min for ${nf.format(count)} recipients`
                      : ""}
                    .
                  </p>
                </div>
              </div>
            </SectionCard>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            {step > 1 ? (
              <Button
                variant="outline"
                onClick={() => setStep(step - 1)}
                disabled={createBroadcast.isPending}
              >
                <Icon icon="lucide:arrow-left" className="size-4" aria-hidden />
                Back
              </Button>
            ) : (
              <Button asChild variant="ghost">
                <Link href="/instagram/campaigns">Cancel</Link>
              </Button>
            )}
            {step === 1 ? (
              <Button onClick={() => setStep(2)} disabled={!canNextFromStep1}>
                Next: audience
                <Icon
                  icon="lucide:arrow-right"
                  className="size-4"
                  aria-hidden
                />
              </Button>
            ) : step === 2 ? (
              <Button onClick={() => setStep(3)}>
                Next: schedule
                <Icon
                  icon="lucide:arrow-right"
                  className="size-4"
                  aria-hidden
                />
              </Button>
            ) : (
              <Button
                onClick={handleSubmit}
                disabled={createBroadcast.isPending || countPending || !count}
              >
                <Icon
                  icon={
                    createBroadcast.isPending
                      ? "lucide:loader-2"
                      : "lucide:check"
                  }
                  className={cn(
                    "size-4",
                    createBroadcast.isPending && "animate-spin",
                  )}
                  aria-hidden
                />
                {createBroadcast.isPending ? "Creating…" : "Create campaign"}
              </Button>
            )}
          </div>
          {step === 3 && !countPending && !count ? (
            <p className="text-muted-foreground -mt-3 text-right text-xs">
              No recipients yet. Go back to Audience to pick some.
            </p>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-6">
          <SectionCard
            title="Summary"
            description={
              step === 3 ? "Check it before you create" : "Fills in as you go"
            }
          >
            <dl className="flex flex-col gap-4">
              <SummaryRow label="Name">
                {form.name.trim() || <Missing>Not set</Missing>}
              </SummaryRow>
              <SummaryRow label="Instagram account">
                {selectedChannel ? (
                  <InstagramChannel name={selectedChannel.name} />
                ) : (
                  <Missing>Not set</Missing>
                )}
              </SummaryRow>
              <SummaryRow label="Template">
                {selectedTemplate ? (
                  <div className="flex flex-col gap-2">
                    <span>{selectedTemplate.displayName}</span>
                    <DmPreview
                      key={selectedTemplate.id}
                      template={selectedTemplate}
                      account={selectedChannel?.name}
                    />
                  </div>
                ) : (
                  <Missing>Not set</Missing>
                )}
              </SummaryRow>
              <SummaryRow label="Recipients">
                {step < 2 ? (
                  <Missing>Chosen in step 2</Missing>
                ) : countPending && count === undefined ? (
                  <Skeleton className="h-5 w-24" />
                ) : count !== undefined ? (
                  <span className="flex flex-col gap-0.5 tabular-nums">
                    <span>{nf.format(count)} contacts</span>
                    {reachable !== undefined && count > 0 ? (
                      <span className="text-muted-foreground text-xs font-normal">
                        {nf.format(reachable)} reachable right now
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <Missing>Not counted yet</Missing>
                )}
              </SummaryRow>
              {variables.length > 0 && step >= 2 ? (
                <SummaryRow label="Variables">
                  {unmapped > 0 ? (
                    <span className="text-warning inline-flex items-center gap-1">
                      <Icon
                        icon="lucide:alert-triangle"
                        className="size-3.5"
                        aria-hidden
                      />
                      {unmapped} of {variables.length} not mapped
                    </span>
                  ) : (
                    <span>All {variables.length} mapped</span>
                  )}
                </SummaryRow>
              ) : null}
              <SummaryRow label="Send time">
                {scheduledDate ? (
                  <span className="tabular-nums">
                    {formatWib(scheduledDate.toISOString())} WIB
                  </span>
                ) : (
                  "As soon as started"
                )}
              </SummaryRow>
            </dl>
          </SectionCard>
        </aside>
      </div>
    </section>
  );
}
