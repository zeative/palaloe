"use client";

import {
  CRM_CONTACT_LABELS,
  type TCrmContactLabel,
  type TCrmCreateBroadcastRequest,
  isViaPhone,
} from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useGetChannels } from "@/app/(protected)/accounts/_api";
import { contactLabelName } from "@/components/contact-label-badge";
import { DetailList, DetailRow } from "@/components/detail-list";
import { EmptyState } from "@/components/empty-state";
import { Field } from "@/components/field";
import { ConnectFirst } from "@/components/onboarding/connect-first";
import { Notice, Page, Section } from "@/components/page";
import { Status } from "@/components/status";
import { MessagePreview } from "@/components/templates/preview";
import { statusOf, type Template } from "@/components/templates/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Segmented } from "@/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  useCreateBroadcast,
  usePreviewContacts,
  usePreviewImportedContacts,
} from "@/services/campaigns";
import { useGetTemplates } from "@/services/templates";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { nf, plural } from "@/utils/format";
import { ImportContactsZone, type ImportedContact } from "./import-contacts";
import { useNow } from "@/hooks/use-now";
import { SENDING, type TSendChannel } from "./shared";

type Channel = {
  id: string;
  name: string;
  type: string;
  externalChannelId: string;
  sample: boolean;
};
type FilterPreview = {
  count: number;
  /** Instagram: how many wrote in the last 24 hours. */
  inWindowCount?: number;
  audience?: { reachable: number };
};
type ImportPreview = { total: number; matched: number; newPhones: number };

const VARIABLE_SOURCES = [
  { value: "{{contact.name}}", label: "Name", on: ["whatsapp", "instagram"] },
  { value: "{{contact.email}}", label: "Email", on: ["whatsapp", "instagram"] },
  {
    value: "{{contact.noWhatsapp}}",
    label: "WhatsApp number",
    on: ["whatsapp"],
  },
];

/** Picked instead of contact data: the text itself goes in the mapping. */
const SAME_TEXT = "same-text";
const isSource = (value: string) =>
  VARIABLE_SOURCES.some((source) => source.value === value);

function unwrap<T>(data: unknown): T | undefined {
  if (!data || typeof data !== "object") return undefined;
  return ("content" in data ? (data as { content: T }).content : data) as T;
}

// The picker is labelled WIB, so read its value as +07:00 whatever the browser's timezone is.
const wibToDate = (local: string) => new Date(`${local}:00+07:00`);

const splitTags = (text: string) =>
  text
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

/** A template to pick, with the first words of what it says. */
function TemplateOption({
  template,
  usable,
  selected,
}: {
  template: Template;
  usable: boolean;
  selected: boolean;
}) {
  const { label, ...look } = statusOf(template.status);
  return (
    <label
      className={cn(
        "flex items-center gap-3 border-b px-3 py-2 transition-colors last:border-b-0",
        usable ? "hover:bg-accent/45 cursor-pointer" : "cursor-not-allowed",
        selected && "bg-accent/70",
      )}
    >
      <RadioGroupItem value={template.id} disabled={!usable} />
      <span
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          !usable && "text-subtle-foreground",
        )}
      >
        <span className="truncate text-sm font-medium">
          {template.displayName || template.name}
        </span>
        <span className="text-muted-foreground truncate text-xs">
          {template.bodyText}
        </span>
      </span>
      {usable ? null : (
        <Status {...look} className="text-muted-foreground text-xs">
          {label}
        </Status>
      )}
    </label>
  );
}

/** A new campaign on one page: what, to whom, when, and how it will look. */
export function CampaignForm({ channel }: { channel: TSendChannel }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const createBroadcast = useCreateBroadcast();
  const previewImport = usePreviewImportedContacts();
  const onWhatsApp = channel === "whatsapp";
  const back = { href: `/${channel}/campaigns`, label: "Campaigns" };

  const [source, setSource] = useState<"filter" | "import">("filter");
  const [imported, setImported] = useState<ImportedContact[]>([]);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(
    null,
  );
  const [when, setWhen] = useState<"now" | "later">("now");
  const [form, setForm] = useState({
    name: "",
    channelId: "",
    templateId: "",
    labels: [] as TCrmContactLabel[],
    tags: "",
    variables: {} as Record<string, string>,
    scheduledAt: "",
  });

  const channelsQuery = useGetChannels({ rows: 100 });
  const channels = (
    unwrap<{ entries?: Channel[] }>(channelsQuery.data)?.entries ?? []
  ).filter(
    (c) => c.type === SENDING[channel].type && !c.sample && !isViaPhone(c),
  );
  // With one account there is nothing to choose.
  const channelId =
    form.channelId || (channels.length === 1 ? channels[0].id : "");
  const account = channels.find((c) => c.id === channelId)?.name;

  const templatesQuery = useGetTemplates();
  const usable = (t: Template) => !onWhatsApp || t.status === "APPROVED";
  const templates = (unwrap<Template[]>(templatesQuery.data) ?? [])
    .filter((t) => !!channelId && t.channelId === channelId)
    .sort((a, b) => Number(usable(b)) - Number(usable(a)));
  const template = templates.find((t) => t.id === form.templateId);
  const variables = template?.bodyVariables ?? [];
  const unmapped = variables.filter((name) => !form.variables[name]?.trim());

  const previewQuery = usePreviewContacts(
    channelId && source === "filter"
      ? {
          channelId,
          filterLabels: form.labels.join(",") || undefined,
          filterTags: form.tags || undefined,
        }
      : undefined,
  );
  const matching = unwrap<FilterPreview>(previewQuery.data);
  const reachable = onWhatsApp
    ? undefined
    : (matching?.audience?.reachable ?? matching?.inWindowCount);
  const count =
    source === "filter"
      ? matching?.count
      : (importPreview?.total ?? (imported.length || undefined));
  const counting =
    source === "filter" ? previewQuery.isFetching : previewImport.isPending;

  const parsed =
    when === "later" && form.scheduledAt ? wibToDate(form.scheduledAt) : null;
  const scheduledAt = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
  const now = useNow();
  const isPast = !!scheduledAt && scheduledAt.getTime() < now;

  const ready =
    !!form.name.trim() &&
    !!channelId &&
    !!template &&
    unmapped.length === 0 &&
    !!count &&
    !counting &&
    (when === "now" || (!!scheduledAt && !isPast));

  const importContacts = (contacts: ImportedContact[]) => {
    setImported(contacts);
    setImportPreview(null);
    if (contacts.length > 0)
      previewImport.mutate(
        contacts.map(({ phone, name }) => ({ phone, name })),
        {
          onSuccess: (res) =>
            setImportPreview(unwrap<ImportPreview>(res) ?? null),
        },
      );
  };

  const create = () => {
    if (!ready || !template) return;
    const payload: TCrmCreateBroadcastRequest = {
      name: form.name,
      channelId,
      templateId: template.id,
      variableMapping: form.variables,
      filterLabels: source === "filter" ? form.labels : [],
      filterTags: source === "filter" ? splitTags(form.tags) : [],
      ...(source === "import"
        ? {
            importedContacts: imported.map(({ phone, name }) => ({
              phone,
              name,
            })),
          }
        : {}),
      ...(scheduledAt ? { scheduledAt } : {}),
    };
    createBroadcast.mutate(payload, {
      onSuccess: (res) => {
        toast.success("Saved as a draft. Start it when you're ready.");
        queryClient.invalidateQueries({ queryKey: ["broadcasts"] });
        router.push(`${back.href}/${unwrap<{ id: string }>(res)?.id}`);
      },
      onError: (e) =>
        toast.error(getError(e).message || "Couldn't create the campaign"),
    });
  };

  if (!channelsQuery.isLoading && !channelsQuery.isError && !channels.length)
    return (
      <Page back={back} title="New campaign">
        <ConnectFirst channel={channel} />
      </Page>
    );

  // The names of the variables, or what will stand there for the customer.
  const preview = template?.bodyText.replace(
    /\{\{([^}]+)\}\}/g,
    (_match, name: string) => {
      const from = VARIABLE_SOURCES.find(
        ({ value }) => value === form.variables[name],
      );
      return from
        ? `[${from.label.toLowerCase()}]`
        : form.variables[name]?.trim() || `[${name}]`;
    },
  );

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        create();
      }}
      className="contents"
    >
      <Page
        back={back}
        title="New campaign"
        actions={
          <>
            <Button asChild variant="ghost" size="sm">
              <Link href={back.href}>Cancel</Link>
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={!ready || createBroadcast.isPending}
              isLoading={createBroadcast.isPending}
            >
              Create
            </Button>
          </>
        }
        aside={
          <div className="flex flex-col lg:sticky lg:top-12 lg:h-[calc(var(--sheet-height)-3rem)]">
            <MessagePreview
              channel={channel}
              account={account}
              headerType={template?.headerType}
              headerText={template?.headerText}
              headerMediaUrl={template?.headerMediaUrl}
              body={preview}
              footer={template?.footerText}
              buttons={template?.buttons}
              className="min-h-64 flex-1 border-b"
            />
            <DetailList>
              <DetailRow label="Recipients">
                {count !== undefined ? (
                  <span
                    className={cn(
                      "font-medium tabular-nums transition-opacity",
                      counting && "opacity-50",
                    )}
                  >
                    {nf.format(count)}
                  </span>
                ) : counting ? (
                  <Skeleton className="my-1 h-3 w-10" />
                ) : (
                  "—"
                )}
              </DetailRow>
              {reachable !== undefined ? (
                <DetailRow label="Can get it now">
                  <span className="tabular-nums">{nf.format(reachable)}</span>
                </DetailRow>
              ) : null}
              {count ? (
                <DetailRow label="Takes about">
                  {/* One message a second. */}
                  {plural(Math.max(1, Math.ceil(count / 60)), "minute")}
                </DetailRow>
              ) : null}
            </DetailList>
          </div>
        }
      >
        {onWhatsApp ? null : (
          <Notice>
            Instagram only reaches whoever wrote in the last 24 hours.
          </Notice>
        )}
        <Section title="Name" bodyClassName="gap-4">
          <Input
            aria-label="Campaign name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="December sale"
          />
          {channels.length > 1 ? (
            <Field id="campaign-channel" label="Sent from">
              <Select
                value={channelId}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, channelId: v, templateId: "" }))
                }
              >
                <SelectTrigger id="campaign-channel">
                  <SelectValue placeholder="Pick an account" />
                </SelectTrigger>
                <SelectContent>
                  {channels.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
        </Section>

        <Section
          title="Template"
          bodyClassName="gap-4"
          action={
            <Button asChild variant="ghost" size="xs" className="-ml-2">
              <Link href={`/${channel}/templates/create`}>
                <Icon icon="solar:add-linear" aria-hidden />
                New
              </Link>
            </Button>
          }
        >
          {templatesQuery.isLoading || channelsQuery.isLoading ? (
            <Skeleton className="h-28 rounded-lg" />
          ) : templatesQuery.isError ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => void templatesQuery.refetch()}
            >
              Couldn&apos;t load templates. Retry
            </Button>
          ) : templates.length === 0 ? (
            <div className="rounded-lg border border-dashed">
              <EmptyState
                icon={
                  <Icon icon="solar:panels-top-left-bold-duotone" aria-hidden />
                }
                title="No templates yet"
                action={{
                  label: "New template",
                  href: `/${channel}/templates/create`,
                }}
                className="py-6"
              />
            </div>
          ) : (
            <RadioGroup
              value={form.templateId}
              onValueChange={(templateId) =>
                setForm((f) => ({ ...f, templateId }))
              }
              aria-label="Template"
              className="custom-scrollbar max-h-72 gap-0 overflow-y-auto rounded-lg border"
            >
              {templates.map((t) => (
                <TemplateOption
                  key={t.id}
                  template={t}
                  usable={usable(t)}
                  selected={t.id === form.templateId}
                />
              ))}
            </RadioGroup>
          )}
          {variables.map((name) => {
            const value = form.variables[name];
            const typed = value !== undefined && !isSource(value);
            const fill = (next: string) =>
              setForm((f) => ({
                ...f,
                variables: { ...f.variables, [name]: next },
              }));
            return (
              <Field key={name} id={`var-${name}`} label={`{{${name}}}`}>
                <div className="flex gap-2">
                  <Select
                    value={typed ? SAME_TEXT : (value ?? "")}
                    onValueChange={(next) =>
                      fill(next === SAME_TEXT ? "" : next)
                    }
                  >
                    <SelectTrigger id={`var-${name}`} className="flex-1">
                      <SelectValue placeholder="Fill it with" />
                    </SelectTrigger>
                    <SelectContent>
                      {VARIABLE_SOURCES.filter(({ on }) =>
                        on.includes(channel),
                      ).map((source) => (
                        <SelectItem key={source.value} value={source.value}>
                          {source.label}
                        </SelectItem>
                      ))}
                      <SelectItem value={SAME_TEXT}>
                        The same for everyone
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {typed ? (
                    <Input
                      autoFocus
                      aria-label={`Text for ${name}`}
                      value={value}
                      onChange={(e) => fill(e.target.value)}
                      className="flex-1"
                    />
                  ) : null}
                </div>
              </Field>
            );
          })}
        </Section>

        <Section title="Recipients" bodyClassName="gap-4">
          {onWhatsApp ? (
            <Segmented
              label="Recipients from"
              value={source}
              onChange={setSource}
              options={[
                { value: "filter", label: "Contacts" },
                { value: "import", label: "CSV file" },
              ]}
            />
          ) : null}
          {source === "filter" ? (
            <>
              <ToggleGroup
                type="multiple"
                variant="outline"
                size="sm"
                value={form.labels}
                onValueChange={(labels) =>
                  setForm((f) => ({
                    ...f,
                    labels: labels as TCrmContactLabel[],
                  }))
                }
                className="flex-wrap justify-start"
                aria-label="Only these stages"
              >
                {CRM_CONTACT_LABELS.map((label) => (
                  <ToggleGroupItem
                    key={label}
                    value={label}
                    className="rounded-full px-2.5"
                  >
                    {contactLabelName(label)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Input
                aria-label="Only these tags, separated by commas"
                value={form.tags}
                onChange={(e) =>
                  setForm((f) => ({ ...f, tags: e.target.value }))
                }
                placeholder="Only tags: vip, reseller"
              />
              {previewQuery.isError && !matching ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() => void previewQuery.refetch()}
                >
                  Couldn&apos;t count them. Retry
                </Button>
              ) : count === 0 ? (
                <p className="text-destructive text-xs">Nobody matches.</p>
              ) : null}
            </>
          ) : (
            <>
              <ImportContactsZone value={imported} onChange={importContacts} />
              {previewImport.isError && imported.length > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() => importContacts(imported)}
                >
                  Couldn&apos;t check them. Retry
                </Button>
              ) : importPreview?.newPhones ? (
                <p className="text-muted-foreground text-xs">
                  {plural(importPreview.newPhones, "new contact")} will be
                  added.
                </p>
              ) : null}
            </>
          )}
        </Section>

        <Section title="When" bodyClassName="gap-3">
          <Segmented
            label="When it goes out"
            value={when}
            onChange={setWhen}
            options={[
              { value: "now", label: "When I start it" },
              { value: "later", label: "At a set time" },
            ]}
          />
          {when === "later" ? (
            <Field
              id="scheduledAt"
              label="Date and time, WIB"
              error={isPast ? "That time has passed" : undefined}
            >
              <Input
                id="scheduledAt"
                type="datetime-local"
                value={form.scheduledAt}
                onChange={(e) =>
                  setForm((f) => ({ ...f, scheduledAt: e.target.value }))
                }
                className="w-56"
                aria-invalid={isPast}
              />
            </Field>
          ) : null}
        </Section>
      </Page>
    </form>
  );
}
