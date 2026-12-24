"use client";

import { Icon } from "@iconify/react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { BackLink } from "@/components/analytics/back-link";
import { SectionCard } from "@/components/analytics/section-card";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { useGetTemplateById } from "@/services/templates";
import { useTemplateActions } from "../_components/template-actions";
import {
  BUTTON_META,
  CATEGORY_LABEL,
  LANGUAGE_LABEL,
  MessagePreview,
  PreviewCard,
  StatusBadge,
  TemplatePageSkeleton,
  canSubmit,
  canSync,
  fillSamples,
  formatWib,
  isEditable,
  statusOf,
  type TemplateButton,
} from "../_components/template-parts";

const back = <BackLink href="/whatsapp/templates" label="Templates" />;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="min-w-0 text-sm font-medium">{children}</dd>
    </div>
  );
}

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0">
      <span className="text-muted-foreground text-xs font-medium">{label}</span>
      {children}
    </div>
  );
}

export default function TemplateDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, isLoading, isError, error, isFetching, refetch } =
    useGetTemplateById(id);
  const template =
    data?.content || (data && !("content" in data) ? data : null);
  const actions = useTemplateActions({
    onDeleted: () => router.push("/whatsapp/templates"),
  });

  if (isLoading) {
    return (
      <section className="flex w-full flex-col gap-6">
        <PageHeader
          breadcrumbs={back}
          title={
            <span className="bg-muted inline-block h-8 w-64 max-w-full animate-pulse rounded-md align-middle" />
          }
          description={
            <span className="bg-muted inline-block h-4 w-80 max-w-full animate-pulse rounded-md" />
          }
          className="pb-0"
        />
        <TemplatePageSkeleton sections={3} />
      </section>
    );
  }

  if (!template) {
    const notFound = !isError || getError(error).status === 404;
    return (
      <section className="flex w-full flex-col gap-6">
        <PageHeader breadcrumbs={back} title="Template" className="pb-0" />
        <div className="bg-card rounded-xl border shadow-sm">
          {notFound ? (
            <EmptyState
              icon={
                <Icon icon="lucide:file-x" className="size-10" aria-hidden />
              }
              title="Template not found"
              description="It may have been deleted. Go back to the list to pick another template."
              action={{
                label: "Back to templates",
                href: "/whatsapp/templates",
              }}
            />
          ) : (
            <ErrorState
              title="Couldn't load this template"
              description="The template didn't load. Check your connection and try again."
              onRetry={() => refetch()}
            />
          )}
        </div>
      </section>
    );
  }

  const status = statusOf(template.status);
  const buttons: TemplateButton[] = Array.isArray(template.buttons)
    ? template.buttons
    : [];
  const variables: string[] = template.bodyVariables ?? [];
  const samples: Record<string, string> = template.bodySample ?? {};
  const syncing = actions.syncingId === template.id;
  const submitting = actions.submittingId === template.id;
  const hasMedia = ["IMAGE", "VIDEO", "DOCUMENT"].includes(template.headerType);

  // The stage decides the one primary action: submit a draft, or check on a review.
  const primary = canSubmit(template.status) ? (
    <Button onClick={() => actions.askSubmit(template)} disabled={submitting}>
      <Icon
        icon={submitting ? "lucide:loader-2" : "lucide:send"}
        className={cn("size-4", submitting && "animate-spin")}
        aria-hidden
      />
      {submitting
        ? "Submitting…"
        : template.status === "REJECTED"
          ? "Resubmit to Meta"
          : "Submit to Meta"}
    </Button>
  ) : canSync(template.status) ? (
    <Button onClick={() => actions.runSync(template.id)} disabled={syncing}>
      <Icon
        icon="lucide:refresh-cw"
        className={cn("size-4", syncing && "animate-spin")}
        aria-hidden
      />
      {syncing ? "Syncing…" : "Sync status"}
    </Button>
  ) : null;

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        breadcrumbs={back}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 wrap-break-word">
              {template.displayName || template.name}
            </span>
            <StatusBadge status={template.status} className="text-sm" />
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <code className="text-sm">{template.name}</code>
            {isFetching ? (
              <span
                className="inline-flex items-center gap-1 text-xs"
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
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => actions.askDelete(template)}
            >
              <Icon icon="lucide:trash-2" className="size-4" aria-hidden />
              Delete
            </Button>
            {isEditable(template.status) ? (
              <Button variant="outline" asChild>
                <Link href={`/whatsapp/templates/${template.id}/edit`}>
                  <Icon icon="lucide:pencil" className="size-4" aria-hidden />
                  Edit
                </Link>
              </Button>
            ) : null}
            {primary}
          </div>
        }
        className="pb-0"
      />

      {isError ? (
        <div
          className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          role="alert"
        >
          <span>
            Couldn&apos;t refresh this template. Showing the last loaded
            version.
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard
            title="Meta review"
            description={status.hint}
            action={
              <Icon
                icon="logos:meta-icon"
                className="size-4"
                aria-label="Meta"
              />
            }
          >
            {template.status === "REJECTED" ? (
              <div
                className="border-destructive/30 bg-destructive/5 mb-5 flex gap-3 rounded-lg border p-4"
                role="alert"
              >
                <Icon
                  icon="lucide:circle-alert"
                  className="text-destructive mt-0.5 size-4 shrink-0"
                  aria-hidden
                />
                <div className="flex flex-col gap-1">
                  <p className="text-destructive text-sm font-medium">
                    Rejection reason
                  </p>
                  <p className="text-destructive/90 text-sm">
                    {template.metaRejectionReason ||
                      "Meta didn't share a reason. Review the content against Meta's template guidelines."}
                  </p>
                </div>
              </div>
            ) : null}
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Fact label="Meta template ID">
                {template.metaTemplateId ? (
                  <code className="text-xs break-all">
                    {template.metaTemplateId}
                  </code>
                ) : (
                  <span className="text-muted-foreground">
                    Not submitted yet
                  </span>
                )}
              </Fact>
              <Fact label="Last updated (WIB)">
                <span className="tabular-nums">
                  {formatWib(template.updatedAt, true)}
                </span>
              </Fact>
            </dl>
          </SectionCard>

          <SectionCard
            title="Content"
            description="What Meta reviews and customers receive"
          >
            <div className="flex flex-col divide-y">
              {template.headerType && template.headerType !== "NONE" ? (
                <Part label={`Header · ${template.headerType.toLowerCase()}`}>
                  {template.headerType === "TEXT" ? (
                    <p className="text-sm font-semibold">
                      {template.headerText || "—"}
                    </p>
                  ) : hasMedia && template.headerMediaUrl ? (
                    <a
                      href={template.headerMediaUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary inline-flex w-fit max-w-full items-center gap-1.5 text-sm underline-offset-4 hover:underline"
                    >
                      <Icon
                        icon="lucide:external-link"
                        className="size-3.5 shrink-0"
                        aria-hidden
                      />
                      <span className="truncate">
                        {decodeURIComponent(
                          template.headerMediaUrl.split("/").pop() ||
                            "Open media",
                        )}
                      </span>
                    </a>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      No media uploaded
                    </p>
                  )}
                </Part>
              ) : null}

              <Part label="Body">
                <p className="text-sm leading-relaxed wrap-break-word whitespace-pre-wrap">
                  {template.bodyText}
                </p>
              </Part>

              {variables.length > 0 ? (
                <Part
                  label={`${variables.length} ${variables.length === 1 ? "variable" : "variables"} with sample values`}
                >
                  <ul className="flex flex-col gap-1.5">
                    {variables.map((v) => (
                      <li
                        key={v}
                        className="flex flex-wrap items-center gap-2 text-sm"
                      >
                        <code className="bg-muted rounded px-1.5 py-0.5 text-xs">{`{{${v}}}`}</code>
                        <Icon
                          icon="lucide:arrow-right"
                          className="text-muted-foreground size-3"
                          aria-hidden
                        />
                        {samples[v] ? (
                          <span>{samples[v]}</span>
                        ) : (
                          <span className="text-muted-foreground">
                            No sample
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </Part>
              ) : null}

              {template.footerText ? (
                <Part label="Footer">
                  <p className="text-muted-foreground text-sm">
                    {template.footerText}
                  </p>
                </Part>
              ) : null}

              {buttons.length > 0 ? (
                <Part
                  label={`${buttons.length} ${buttons.length === 1 ? "button" : "buttons"}`}
                >
                  <ul className="flex flex-col gap-2">
                    {buttons.map((btn, i) => (
                      <li
                        key={i}
                        className="flex min-w-0 items-center gap-2 rounded-md border px-3 py-2 text-sm"
                      >
                        <Icon
                          icon={BUTTON_META[btn.type]?.icon ?? "lucide:reply"}
                          className="text-muted-foreground size-3.5 shrink-0"
                          aria-hidden
                        />
                        <span className="font-medium">{btn.text}</span>
                        <span className="text-muted-foreground text-xs">
                          {BUTTON_META[btn.type]?.label}
                        </span>
                        {btn.url || btn.phone_number ? (
                          <span className="text-muted-foreground ml-auto truncate text-xs">
                            {btn.url || btn.phone_number}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </Part>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard title="Details">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Fact label="Category">
                {CATEGORY_LABEL[template.category] ?? template.category}
              </Fact>
              <Fact label="Language">
                {LANGUAGE_LABEL[template.language] ?? template.language}
              </Fact>
              <Fact label="WhatsApp channel">
                {template.channel?.name ? (
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Icon
                      icon="logos:whatsapp-icon"
                      className="size-3.5 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">{template.channel.name}</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">No channel</span>
                )}
              </Fact>
              <Fact label="Created by">
                {template.createdBy?.fullName || (
                  <span className="text-muted-foreground">Unknown</span>
                )}
              </Fact>
              <Fact label="Created (WIB)">
                <span className="tabular-nums">
                  {formatWib(template.createdAt, true)}
                </span>
              </Fact>
              {template._count?.broadcasts !== undefined ? (
                <Fact label="Used in campaigns">
                  <span className="tabular-nums">
                    {template._count.broadcasts}
                  </span>
                </Fact>
              ) : null}
            </dl>
          </SectionCard>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <PreviewCard
            note={
              variables.length > 0 ? (
                <p className="text-muted-foreground text-xs">
                  Variables show their sample values.
                </p>
              ) : null
            }
          >
            <MessagePreview
              headerType={template.headerType}
              headerText={template.headerText}
              headerMediaUrl={template.headerMediaUrl}
              body={fillSamples(template.bodyText || "", samples)}
              footer={template.footerText}
              buttons={buttons}
            />
          </PreviewCard>
        </div>
      </div>

      {actions.dialogs}
    </section>
  );
}
