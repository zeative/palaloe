"use client";

import { Icon } from "@/components/icon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SENDING, type TSendChannel } from "@/components/campaigns/shared";
import { DetailList, DetailRow } from "@/components/detail-list";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { RowMenu } from "@/components/list";
import { Notice, Page, RefreshFailed } from "@/components/page";
import { Status } from "@/components/status";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import { useGetTemplateById } from "@/services/templates";
import { getError } from "@/utils/api";
import { nf } from "@/utils/format";
import { useTemplateActions } from "./actions";
import { TemplateForm } from "./form";
import { MessagePreview } from "./preview";
import {
  CATEGORY_LABEL,
  LANGUAGE_LABEL,
  canSubmit,
  canSync,
  fillSamples,
  instagramNotes,
  isEditable,
  statusOf,
  type Template,
} from "./shared";

const backOf = (channel: TSendChannel) => ({
  href: `/${channel}/templates`,
  label: t("Templates"),
});

/** A template by its id, or the page to show while there is none. */
function useTemplatePage(id: string, channel: TSendChannel) {
  const query = useGetTemplateById(id);
  const { data, isLoading, isError, error, refetch } = query;
  const template: Template | null =
    data?.content || (data && !("content" in data) ? data : null);
  const back = backOf(channel);
  const { label } = SENDING()[channel];

  let instead: React.ReactNode = null;
  if (isLoading)
    instead = (
      <Page
        back={back}
        title={<Skeleton className="h-4 w-40" />}
        aside={
          <div className="flex flex-col gap-4 p-5">
            {["w-1/2", "w-2/3", "w-1/3"].map((width) => (
              <Skeleton key={width} className={`h-3.5 ${width}`} />
            ))}
          </div>
        }
      >
        <div
          className="grid flex-1 place-items-center p-6"
          aria-busy="true"
          aria-label={t("Loading")}
        >
          <Skeleton className="h-40 w-72 rounded-xl" />
        </div>
      </Page>
    );
  else if (!template)
    instead = (
      <Page back={back} title={t("Template")}>
        {!isError || getError(error).status === 404 ? (
          <EmptyState
            icon={<Icon icon="solar:file-x-bold-duotone" aria-hidden />}
            title={t("Template not found")}
            action={{ label: t("Back to templates"), href: back.href }}
          />
        ) : (
          <ErrorState
            title={t("Couldn't load this template")}
            onRetry={() => void refetch()}
          />
        )}
      </Page>
    );
  else if (
    template.channel?.type &&
    template.channel.type !== SENDING()[channel].type
  ) {
    const its = channel === "whatsapp" ? "instagram" : "whatsapp";
    instead = (
      <Page back={back} title={template.displayName || template.name}>
        <EmptyState
          icon={<Icon icon="solar:panels-top-left-bold-duotone" aria-hidden />}
          title={t("This template isn't for {name}", { name: label })}
          action={{
            label: t("Open it in {name}", { name: SENDING()[its].label }),
            href: `/${its}/templates/${template.id}`,
          }}
        />
      </Page>
    );
  }
  return { ...query, template, instead, back };
}

/** One template: the message as it arrives, and the facts beside it. */
export function TemplateDetail({
  id,
  channel,
}: {
  id: string;
  channel: TSendChannel;
}) {
  const router = useRouter();
  const { template, instead, back, isError, isFetching, refetch } =
    useTemplatePage(id, channel);
  const actions = useTemplateActions({
    onDeleted: () => router.push(back.href),
  });
  if (instead || !template) return instead;

  const reviewed = channel === "whatsapp";
  const { label, ...look } = statusOf(template.status);
  const variables = template.bodyVariables ?? [];
  const samples = template.bodySample ?? {};
  const notes = reviewed ? [] : instagramNotes(template.bodyText);

  return (
    <Page
      back={back}
      title={template.displayName || template.name}
      meta={
        reviewed ? (
          <span className="ml-1.5 max-sm:hidden">
            <Status {...look}>{label}</Status>
          </span>
        ) : null
      }
      busy={isFetching}
      actions={
        <>
          <RowMenu label={t("More actions")}>
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => actions.askDelete(template)}
            >
              <Icon
                icon="solar:trash-bin-minimalistic-linear"
                className="size-4"
                aria-hidden
              />
              {t("Delete")}
            </DropdownMenuItem>
          </RowMenu>
          {isEditable(channel, template.status) ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`${back.href}/${template.id}/edit`}>{t("Edit")}</Link>
            </Button>
          ) : null}
          {canSubmit(channel, template.status) ? (
            <Button size="sm" onClick={() => actions.askSubmit(template)}>
              {template.status === "REJECTED" ? t("Submit again") : t("Submit")}
            </Button>
          ) : canSync(channel, template.status) ? (
            <Button
              size="sm"
              onClick={() => actions.runSync(template.id)}
              isLoading={actions.syncingId === template.id}
            >
              {t("Check with Meta")}
            </Button>
          ) : null}
        </>
      }
      aside={
        <DetailList className="lg:sticky lg:top-12">
          <DetailRow label={t("Sent from")}>
            {template.channel?.name ?? "—"}
          </DetailRow>
          {reviewed ? (
            <>
              <DetailRow label={t("Category")}>
                {CATEGORY_LABEL()[template.category] ?? template.category}
              </DetailRow>
              <DetailRow label={t("Language")}>
                {LANGUAGE_LABEL()[template.language] ?? template.language}
              </DetailRow>
              <DetailRow label={t("Name at Meta")}>{template.name}</DetailRow>
            </>
          ) : null}
          {variables.map((name) => (
            <DetailRow key={name} label={`{{${name}}}`}>
              {samples[name] || (
                <span className="text-subtle-foreground">
                  {t("No example")}
                </span>
              )}
            </DetailRow>
          ))}
          {reviewed
            ? template.buttons?.map((button, i) =>
                button.url || button.phone_number ? (
                  <DetailRow key={i} label={button.text}>
                    <span className="break-all">
                      {button.url || button.phone_number}
                    </span>
                  </DetailRow>
                ) : null,
              )
            : null}
          {template._count ? (
            <DetailRow label={t("Campaigns")}>
              {nf.format(template._count.broadcasts)}
            </DetailRow>
          ) : null}
          <DetailRow label={t("Made by")}>
            {template.createdBy?.fullName ?? "—"}
          </DetailRow>
          <DetailRow label={t("Changed")}>
            <Time value={template.updatedAt} as="datetime" />
          </DetailRow>
        </DetailList>
      }
    >
      {isError ? (
        <RefreshFailed
          what={t("this template")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      {template.status === "REJECTED" ? (
        <Notice tone="danger" role="alert">
          {template.metaRejectionReason || t("Meta gave no reason.")}
        </Notice>
      ) : null}
      {notes.map((note) => (
        <Notice key={note}>{note}</Notice>
      ))}
      <MessagePreview
        channel={channel}
        account={template.channel?.name}
        headerType={template.headerType}
        headerText={template.headerText}
        headerMediaUrl={template.headerMediaUrl}
        body={fillSamples(template.bodyText || "", samples)}
        footer={template.footerText}
        buttons={template.buttons}
        className="min-h-96 flex-1"
      />
      {actions.dialogs}
    </Page>
  );
}

/** The form for one that is there; on WhatsApp only while Meta lets it change. */
export function EditTemplate({
  id,
  channel,
}: {
  id: string;
  channel: TSendChannel;
}) {
  const { template, instead, back } = useTemplatePage(id, channel);
  if (instead || !template) return instead;
  if (!isEditable(channel, template.status))
    return (
      <Page back={back} title={template.displayName || template.name}>
        <EmptyState
          icon={
            <Icon
              icon="solar:lock-keyhole-minimalistic-bold-duotone"
              aria-hidden
            />
          }
          title={t("This one can't change any more")}
          description={t("Meta has it. Make a new one instead.")}
          action={{ label: t("New template"), href: `${back.href}/create` }}
        />
      </Page>
    );
  return <TemplateForm channel={channel} template={template} />;
}
