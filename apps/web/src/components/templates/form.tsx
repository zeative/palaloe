"use client";

import { isReviewed } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useGetChannels } from "@/app/(protected)/accounts/_api";
import { SENDING, type TSendChannel } from "@/components/campaigns/shared";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AccountItem } from "@/components/campaigns/account-item";
import { Field } from "@/components/field";
import { Notice, Page, Section } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { inWords, t } from "@/i18n";
import {
  useCreateTemplate,
  useUpdateTemplate,
  useUploadHeaderMedia,
} from "@/services/templates";
import { cn } from "@/utils/classname";
import { MessagePreview } from "./preview";
import {
  BUTTON_META,
  CATEGORY_LABEL,
  HEADER_OPTIONS,
  LANGUAGE_LABEL,
  errorMessage,
  fileNameOf,
  fillSamples,
  instagramNotes,
  isMedia,
  unwrap,
  type ApiResult,
  type HeaderType,
  type Template,
  type TemplateButton,
} from "./shared";

type Channel = {
  id: string;
  name: string;
  type: string;
  externalChannelId: string;
  sample: boolean;
};
type Category = "MARKETING" | "UTILITY" | "AUTHENTICATION";

type FormState = {
  displayName: string;
  name: string;
  category: Category;
  language: string;
  channelId: string;
  headerType: HeaderType;
  headerText: string;
  headerMediaUrl: string;
  headerMediaHandle: string;
  bodyText: string;
  footerText: string;
  buttons: TemplateButton[];
  bodyVariables: string[];
  bodySample: Record<string, string>;
};
type FieldKey = "displayName" | "channelId" | "bodyText";

// What the platforms send as a header and Meta's sample upload takes.
const FILES = inWords((): Record<string, { accept: string; note: string }> => ({
  IMAGE: { accept: "image/jpeg,image/png", note: t("JPG or PNG, up to 5 MB") },
  VIDEO: { accept: "video/mp4", note: t("MP4, up to 16 MB") },
  DOCUMENT: { accept: "application/pdf,.pdf", note: t("PDF, up to 16 MB") },
}));
const QUICK_VARIABLES = ["name", "amount", "date", "product"];
const BODY_LIMIT: Record<TSendChannel, number> = {
  whatsapp: 1024,
  instagram: 1000,
};
const SHORT_LIMIT = 60;
const MAX_BUTTONS = 10;

const toForm = (now?: Template): FormState => ({
  displayName: now?.displayName || "",
  name: now?.name || "",
  category: (now?.category as Category) || "MARKETING",
  language: now?.language || "id",
  channelId: now?.channelId || "",
  headerType: (now?.headerType as HeaderType) || "NONE",
  headerText: now?.headerText || "",
  headerMediaUrl: now?.headerMediaUrl || "",
  headerMediaHandle: now?.headerMediaHandle || "",
  bodyText: now?.bodyText || "",
  footerText: now?.footerText || "",
  buttons: Array.isArray(now?.buttons) ? now.buttons : [],
  bodyVariables: now?.bodyVariables || [],
  bodySample: now?.bodySample || {},
});

const toSafeName = (value: string) =>
  value
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");

const variablesIn = (text: string) => [
  ...new Set([...text.matchAll(/\{\{([^}]+)\}\}/g)].map((match) => match[1])),
];

/** A new template, or changes to one, with the message beside it as you type. */
export function TemplateForm({
  channel,
  template,
}: {
  channel: TSendChannel;
  template?: Template;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const createTemplate = useCreateTemplate();
  const updateTemplate = useUpdateTemplate();
  const uploadMedia = useUploadHeaderMedia();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const saved = useRef(false);

  const onWhatsApp = channel === "whatsapp";
  const list = `/${channel}/templates`;
  const back = template
    ? {
        href: `${list}/${template.id}`,
        label: template.displayName || template.name,
      }
    : { href: list, label: t("Templates") };

  const { data: channelsData, isLoading: channelsLoading } = useGetChannels({
    rows: 100,
  });
  const channels: Channel[] = (channelsData?.content?.entries || []).filter(
    (c: Channel) => c.type === SENDING()[channel].type && !c.sample,
  );

  const [initial] = useState(() => toForm(template));
  const [form, setForm] = useState<FormState>(initial);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>(
    {},
  );
  const [submitted, setSubmitted] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  // With one account there is nothing to choose.
  const channelId =
    form.channelId || (channels.length === 1 ? channels[0].id : "");
  const picked = channels.find((c) => c.id === channelId);
  const account = picked?.name;
  /** What only Meta asks for, and only Meta's templates have. */
  const reviewed = !!picked && isReviewed(picked);
  const isPending = createTemplate.isPending || updateTemplate.isPending;
  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initial),
    [form, initial],
  );

  // Closing the tab or reloading with unsaved edits asks first.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const errors: Partial<Record<FieldKey, string>> = {
    displayName: !form.displayName.trim()
      ? t("Give it a name")
      : !form.name
        ? t("Use at least one letter or number")
        : undefined,
    channelId: channelId ? undefined : t("Pick an account"),
    bodyText: !form.bodyText.trim()
      ? t("Write the message")
      : form.bodyText.length > BODY_LIMIT[channel]
        ? t("Up to {max} characters", { max: BODY_LIMIT[channel] })
        : undefined,
  };
  const errorFor = (key: FieldKey) =>
    submitted || touched[key] ? errors[key] : undefined;
  const touch = (key: FieldKey) =>
    setTouched((now) => (now[key] ? now : { ...now, [key]: true }));
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const writeBody = (text: string) => {
    const names = variablesIn(text);
    setForm((f) => ({
      ...f,
      bodyText: text,
      bodyVariables: names,
      bodySample: Object.fromEntries(
        names.map((name) => [name, f.bodySample[name] || ""]),
      ),
    }));
  };

  // Inserts at the caret instead of always appending, then puts the caret after the token.
  const insertVariable = (name: string) => {
    const el = bodyRef.current;
    const token = `{{${name}}}`;
    const start = el?.selectionStart ?? form.bodyText.length;
    const end = el?.selectionEnd ?? form.bodyText.length;
    writeBody(form.bodyText.slice(0, start) + token + form.bodyText.slice(end));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const pickHeader = (headerType: HeaderType) => {
    if (headerType === form.headerType) return;
    // A file of one kind sent as another fails, so a switch drops it.
    setForm((f) => ({
      ...f,
      headerType,
      headerMediaUrl: "",
      headerMediaHandle: "",
    }));
    setUploadedName(null);
    setUploadError(null);
  };

  const upload = (file: File) => {
    setUploadError(null);
    uploadMedia.mutate(
      { file, headerType: form.headerType },
      {
        onSuccess: (res: ApiResult<{ url: string; handle: string }>) => {
          setForm((f) => ({
            ...f,
            headerMediaUrl: unwrap(res)?.url || "",
            headerMediaHandle: unwrap(res)?.handle || "",
          }));
          setUploadedName(file.name);
        },
        onError: (e) =>
          setUploadError(errorMessage(e, t("That didn't upload. Try again."))),
      },
    );
  };

  const setButton = (
    index: number,
    field: keyof TemplateButton,
    value: string,
  ) =>
    setForm((f) => ({
      ...f,
      buttons: f.buttons.map((button, i) =>
        i === index ? { ...button, [field]: value } : button,
      ),
    }));

  const save = () => {
    setSubmitted(true);
    const firstInvalid = (
      ["displayName", "channelId", "bodyText"] as FieldKey[]
    ).find((key) => errors[key]);
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }

    const media = isMedia(form.headerType);
    const payload = {
      ...form,
      channelId,
      // null (not undefined) so an edit can actually clear the header; the API skips undefined fields.
      headerType: form.headerType === "NONE" ? null : form.headerType,
      headerText: form.headerType === "TEXT" ? form.headerText : null,
      headerMediaUrl: media ? form.headerMediaUrl : null,
      headerMediaHandle:
        media && form.headerMediaHandle ? form.headerMediaHandle : null,
      buttons: reviewed ? form.buttons.filter((button) => button.text) : [],
    };
    const done = (message: string, id?: string) => {
      saved.current = true;
      toast.success(message);
      queryClient.invalidateQueries({ queryKey: ["broadcast-templates"] });
      router.push(id ? `${list}/${id}` : list);
    };
    if (template)
      updateTemplate.mutate(
        { id: template.id, ...payload },
        {
          onSuccess: () => done(t("Saved"), template.id),
          onError: (e) => toast.error(errorMessage(e, t("Couldn't save it"))),
        },
      );
    else
      createTemplate.mutate(payload, {
        onSuccess: (res: ApiResult<{ id: string }>) =>
          done(
            reviewed ? t("Saved. Submit it when it's ready.") : t("Saved"),
            unwrap(res)?.id,
          ),
        onError: (e) => toast.error(errorMessage(e, t("Couldn't save it"))),
      });
  };

  const file = FILES()[form.headerType];
  const notes = onWhatsApp ? [] : instagramNotes(form.bodyText);
  const headers = HEADER_OPTIONS().filter(
    // One made elsewhere may have a header this channel cannot send: show it.
    ({ on, value }) => on.includes(channel) || value === form.headerType,
  );

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="contents"
    >
      <Page
        back={{
          ...back,
          // Client-side navigation skips beforeunload, so the link asks instead.
          onClick: (event) => {
            if (!isDirty || isPending) return;
            event.preventDefault();
            setLeaveTo(back.href);
          },
        }}
        title={template ? t("Edit") : t("New template")}
        actions={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="max-md:hidden"
              disabled={isPending}
              onClick={() =>
                isDirty ? setLeaveTo(back.href) : router.push(back.href)
              }
            >
              {t("Cancel")}
            </Button>
            <Button
              type="submit"
              size="sm"
              isLoading={isPending}
              disabled={
                isPending || uploadMedia.isPending || (!!template && !isDirty)
              }
            >
              {t("Save")}
            </Button>
          </>
        }
        aside={
          <div className="flex flex-col lg:sticky lg:top-12 lg:h-[calc(var(--sheet-height)-3rem)]">
            <MessagePreview
              channel={channel}
              account={account}
              headerType={form.headerType}
              headerText={form.headerText}
              headerMediaUrl={form.headerMediaUrl}
              body={fillSamples(form.bodyText, form.bodySample)}
              footer={form.footerText}
              buttons={reviewed ? form.buttons : null}
              className="min-h-72 flex-1"
            />
          </div>
        }
      >
        {template?.status === "REJECTED" && template.metaRejectionReason ? (
          <Notice tone="danger">{template.metaRejectionReason}</Notice>
        ) : null}
        {notes.map((note) => (
          <Notice key={note}>{note}</Notice>
        ))}

        <Section title={t("Name")} bodyClassName="gap-4">
          <Field
            id="displayName"
            label={t("Template name")}
            hideLabel
            error={errorFor("displayName")}
          >
            <Input
              id="displayName"
              value={form.displayName}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  displayName: e.target.value,
                  name: toSafeName(e.target.value),
                }))
              }
              onBlur={() => touch("displayName")}
              placeholder={t("December sale")}
              aria-invalid={!!errorFor("displayName")}
            />
          </Field>
          {channels.length !== 1 && !channelsLoading ? (
            <Field
              id="channelId"
              label={t("Sent from")}
              error={errorFor("channelId")}
            >
              <Select
                value={channelId}
                onValueChange={(v) => {
                  set("channelId", v);
                  touch("channelId");
                }}
              >
                <SelectTrigger
                  id="channelId"
                  aria-invalid={!!errorFor("channelId")}
                >
                  <SelectValue placeholder={t("Pick an account")} />
                </SelectTrigger>
                <SelectContent>
                  {channels.map((c) => (
                    <AccountItem key={c.id} account={c} />
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          {reviewed ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="category" label={t("Category")}>
                <Select
                  value={form.category}
                  onValueChange={(v) => set("category", v as Category)}
                >
                  <SelectTrigger id="category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATEGORY_LABEL()).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field id="language" label={t("Language")}>
                <Select
                  value={form.language}
                  onValueChange={(v) => set("language", v)}
                >
                  <SelectTrigger id="language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(LANGUAGE_LABEL()).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          ) : null}
        </Section>

        <Section title={t("Header")} bodyClassName="gap-3">
          <Segmented
            wide
            label={t("Header")}
            options={headers}
            value={form.headerType}
            onChange={pickHeader}
          />
          {form.headerType === "TEXT" ? (
            <Input
              aria-label={t("Title")}
              value={form.headerText}
              onChange={(e) => set("headerText", e.target.value)}
              placeholder={t("Something for you")}
              maxLength={SHORT_LIMIT}
            />
          ) : null}
          {file ? (
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                disabled={uploadMedia.isPending}
                onClick={() => fileRef.current?.click()}
                className={cn(
                  "border-input hover:border-subtle-foreground/60 focus-visible:ring-ring/50 flex h-14 items-center gap-3 rounded-lg border border-dashed px-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none",
                  !form.headerMediaUrl && "texture-dots",
                )}
              >
                {uploadMedia.isPending ? (
                  <Spinner className="text-muted-foreground" />
                ) : (
                  <Icon
                    icon={
                      form.headerMediaUrl
                        ? "solar:check-linear"
                        : "solar:upload-minimalistic-linear"
                    }
                    className="text-muted-foreground size-4"
                    aria-hidden
                  />
                )}
                <span className="min-w-0 flex-1 truncate font-medium">
                  {uploadMedia.isPending
                    ? t("Uploading…")
                    : form.headerMediaUrl
                      ? uploadedName || fileNameOf(form.headerMediaUrl)
                      : t("Choose a file")}
                </span>
                <span className="text-subtle-foreground text-xs">
                  {form.headerMediaUrl ? t("Replace") : file.note}
                </span>
              </button>
              <input
                ref={fileRef}
                type="file"
                tabIndex={-1}
                aria-hidden
                accept={file.accept}
                className="sr-only"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) upload(picked);
                  e.target.value = "";
                }}
              />
              {uploadError ? (
                <p role="alert" className="text-destructive text-xs">
                  {uploadError}
                </p>
              ) : null}
            </div>
          ) : null}
        </Section>

        <Section title={t("Message")} bodyClassName="gap-4">
          <Field
            id="bodyText"
            label={t("Text")}
            hideLabel
            error={errorFor("bodyText")}
          >
            <Textarea
              id="bodyText"
              ref={bodyRef}
              value={form.bodyText}
              onChange={(e) => writeBody(e.target.value)}
              onBlur={() => touch("bodyText")}
              placeholder={t("Hi {{name}}, we have something new for you")}
              rows={6}
              className="resize-y"
              aria-invalid={!!errorFor("bodyText")}
            />
            <div className="-ml-2 flex flex-wrap items-center gap-1">
              {QUICK_VARIABLES.map((name) => (
                <Button
                  key={name}
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="text-muted-foreground font-normal"
                  onClick={() => insertVariable(name)}
                >
                  <Icon icon="solar:add-linear" aria-hidden />
                  {name}
                </Button>
              ))}
              {form.bodyText.length > BODY_LIMIT[channel] * 0.7 ? (
                <span className="text-subtle-foreground ml-auto text-xs tabular-nums">
                  {form.bodyText.length} / {BODY_LIMIT[channel]}
                </span>
              ) : null}
            </div>
          </Field>
          {form.bodyVariables.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {form.bodyVariables.map((name) => (
                <Field
                  key={name}
                  id={`sample-${name}`}
                  label={t("Example {name}", { name })}
                >
                  <Input
                    id={`sample-${name}`}
                    value={form.bodySample[name] || ""}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        bodySample: {
                          ...f.bodySample,
                          [name]: e.target.value,
                        },
                      }))
                    }
                  />
                </Field>
              ))}
            </div>
          ) : null}
        </Section>

        {onWhatsApp ? (
          <Section
            title={reviewed ? t("Footer and buttons") : t("Footer")}
            bodyClassName="gap-4"
          >
            <Field
              id="footerText"
              label={t("Footer")}
              hideLabel={!reviewed}
              optional={reviewed}
            >
              <Input
                id="footerText"
                value={form.footerText}
                onChange={(e) => set("footerText", e.target.value)}
                placeholder={t("Reply STOP to unsubscribe")}
                maxLength={SHORT_LIMIT}
              />
            </Field>
            <div className={cn("flex flex-col gap-2", !reviewed && "hidden")}>
              {form.buttons.map((button, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Icon
                    icon={BUTTON_META()[button.type].icon}
                    className="text-muted-foreground size-4 shrink-0"
                    aria-label={BUTTON_META()[button.type].label}
                  />
                  <Input
                    value={button.text}
                    onChange={(e) => setButton(i, "text", e.target.value)}
                    placeholder={t("Label")}
                    aria-label={t("Button {n} label", { n: i + 1 })}
                    maxLength={25}
                  />
                  {button.type === "QUICK_REPLY" ? null : (
                    <Input
                      type={button.type === "URL" ? "url" : "tel"}
                      value={
                        (button.type === "URL"
                          ? button.url
                          : button.phone_number) || ""
                      }
                      onChange={(e) =>
                        setButton(
                          i,
                          button.type === "URL" ? "url" : "phone_number",
                          e.target.value,
                        )
                      }
                      placeholder={
                        button.type === "URL" ? "https://" : "+62 812 3456 7890"
                      }
                      aria-label={
                        button.type === "URL"
                          ? t("Button {n} link", { n: i + 1 })
                          : t("Button {n} phone number", { n: i + 1 })
                      }
                    />
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="text-muted-foreground"
                    aria-label={t("Remove button {n}", { n: i + 1 })}
                    onClick={() =>
                      set(
                        "buttons",
                        form.buttons.filter((_, other) => other !== i),
                      )
                    }
                  >
                    <Icon
                      icon="solar:close-linear"
                      className="size-4"
                      aria-hidden
                    />
                  </Button>
                </div>
              ))}
              {form.buttons.length < MAX_BUTTONS ? (
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(BUTTON_META()) as TemplateButton["type"][]).map(
                    (type) => (
                      <Button
                        key={type}
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          set("buttons", [
                            ...form.buttons,
                            { type, text: "", url: "", phone_number: "" },
                          ])
                        }
                      >
                        <Icon icon="solar:add-linear" aria-hidden />
                        {BUTTON_META()[type].label}
                      </Button>
                    ),
                  )}
                </div>
              ) : null}
            </div>
          </Section>
        ) : null}
      </Page>

      <ConfirmDialog
        open={!!leaveTo}
        onOpenChange={(open) => !open && setLeaveTo(null)}
        title={t("Discard your changes?")}
        description={t("They aren't saved.")}
        cancelLabel={t("Keep editing")}
        confirmLabel={t("Discard")}
        confirmVariant="destructive"
        onConfirm={() => {
          saved.current = true;
          if (leaveTo) router.push(leaveTo);
        }}
      />
    </form>
  );
}
