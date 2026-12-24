"use client";

import { Icon } from "@iconify/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BackLink } from "@/components/analytics/back-link";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getError } from "@/utils/api";
import { useGetTemplateById } from "@/services/templates";
import TemplateForm from "../../_components/template-form";
import {
  StatusBadge,
  TemplatePageSkeleton,
  isEditable,
  statusOf,
} from "../../_components/template-parts";

export default function EditTemplatePage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, isError, error, refetch } = useGetTemplateById(id);
  const template =
    data?.content || (data && !("content" in data) ? data : null);
  const back = <BackLink href={`/whatsapp/templates/${id}`} label="Template" />;

  if (isLoading) {
    return (
      <section className="flex w-full flex-col gap-6">
        <PageHeader breadcrumbs={back} title="Edit template" className="pb-0" />
        <TemplatePageSkeleton sections={4} />
      </section>
    );
  }

  if (!template) {
    const notFound = !isError || getError(error).status === 404;
    return (
      <section className="flex w-full flex-col gap-6">
        <PageHeader
          breadcrumbs={
            <BackLink href="/whatsapp/templates" label="Templates" />
          }
          title="Edit template"
          className="pb-0"
        />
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

  // The API only accepts edits to drafts and rejected templates; say so instead of letting the save fail.
  if (!isEditable(template.status)) {
    return (
      <section className="flex w-full flex-col gap-6">
        <PageHeader
          breadcrumbs={back}
          title={
            <span className="flex flex-wrap items-center gap-3">
              Edit template
              <StatusBadge status={template.status} className="text-sm" />
            </span>
          }
          className="pb-0"
        />
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={<Icon icon="lucide:lock" className="size-10" aria-hidden />}
            title={`${statusOf(template.status).label} templates can't be edited`}
            description="Only drafts and rejected templates can change. To use different content, create a new template."
          />
          <div className="-mt-6 flex justify-center gap-2 pb-12">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/whatsapp/templates/${id}`}>View template</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/whatsapp/templates/create">New template</Link>
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return <TemplateForm mode="edit" initialData={template} />;
}
