"use client";

import { Icon } from "@iconify/react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useGetChannels } from "@/app/(protected)/accounts/_api";
import { BackLink } from "@/components/analytics/back-link";
import { SectionCard } from "@/components/analytics/section-card";
import { PageHeader } from "@/components/page-header";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/utils/classname";
import {
  useCreateTemplate,
  useUpdateTemplate,
  useUploadHeaderMedia,
} from "@/services/templates";
import {
  BUTTON_META,
  MEDIA_HEADERS,
  MessagePreview,
  PreviewCard,
  StatusBadge,
  errorMessage,
  fillSamples,
  unwrap,
  type ApiResult,
  type HeaderType,
  type Template,
  type TemplateButton,
} from "./template-parts";

interface TemplateFormProps {
  initialData?: Template;
  mode: "create" | "edit";
}

type Channel = { id: string; name: string; type: string };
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

const HEADER_OPTIONS: { value: HeaderType; label: string; icon: string }[] = [
  { value: "NONE", label: "None", icon: "lucide:minus" },
  { value: "TEXT", label: "Text", icon: "lucide:type" },
  { value: "IMAGE", label: "Image", icon: "lucide:image" },
  { value: "VIDEO", label: "Video", icon: "lucide:video" },
  { value: "DOCUMENT", label: "Document", icon: "lucide:file-text" },
];

// What WhatsApp sends as a header and Meta's sample upload takes.
const MEDIA_ACCEPT: Record<string, string> = {
  IMAGE: "image/jpeg,image/png",
  VIDEO: "video/mp4",
  DOCUMENT: "application/pdf,.pdf",
};
const QUICK_VARIABLES = ["name", "amount", "date", "product"];
const BODY_LIMIT = 1024;
const SHORT_LIMIT = 60;
const MAX_BUTTONS = 10;

function toForm(d?: Template): FormState {
  return {
    displayName: d?.displayName || "",
    name: d?.name || "",
    category: (d?.category as Category) || "MARKETING",
    language: d?.language || "id",
    channelId: d?.channelId || "",
    headerType: (d?.headerType as HeaderType) || "NONE",
    headerText: d?.headerText || "",
    headerMediaUrl: d?.headerMediaUrl || "",
    headerMediaHandle: d?.headerMediaHandle || "",
    bodyText: d?.bodyText || "",
    footerText: d?.footerText || "",
    buttons: Array.isArray(d?.buttons) ? d.buttons : [],
    bodyVariables: d?.bodyVariables || [],
    bodySample: d?.bodySample || {},
  };
}

const toSafeName = (val: string) =>
  val
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");

const extractVariables = (text: string): string[] => {
  const matches = text.match(/\{\{([^}]+)\}\}/g) || [];
  return [...new Set(matches.map((m) => m.slice(2, -2)))];
};

function Field({
  id,
  label,
  required,
  hint,
  error,
  counter,
  children,
  className,
}: {
  id?: string;
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  counter?: { value: number; max: number };
  children: ReactNode;
  className?: string;
}) {
  const over = counter ? counter.value > counter.max : false;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>
          {label}
          {required ? <span className="text-destructive"> *</span> : null}
        </Label>
        {counter ? (
          <span
            className={cn(
              "text-muted-foreground text-xs tabular-nums",
              over && "text-destructive font-medium",
            )}
          >
            {counter.value} / {counter.max}
          </span>
        ) : null}
      </div>
      {children}
      {error ? (
        <p
          id={id ? `${id}-error` : undefined}
          className="text-destructive flex items-center gap-1 text-xs"
        >
          <Icon
            icon="lucide:circle-alert"
            className="size-3.5 shrink-0"
            aria-hidden
          />
          {error}
        </p>
      ) : hint ? (
        <p className="text-muted-foreground text-xs">{hint}</p>
      ) : null}
    </div>
  );
}

export default function TemplateForm({ initialData, mode }: TemplateFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const createTemplate = useCreateTemplate();
  const updateTemplate = useUpdateTemplate();
  const uploadMedia = useUploadHeaderMedia();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const saved = useRef(false);

  const { data: channelsData, isLoading: channelsLoading } = useGetChannels({
    rows: 100,
  });
  const channels: Channel[] = (channelsData?.content?.entries || []).filter(
    (c: Channel) => c.type === "WHATSAPP",
  );

  const [initial] = useState(() => toForm(initialData));
  const [form, setForm] = useState<FormState>(initial);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>(
    {},
  );
  const [submitted, setSubmitted] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  const backHref =
    mode === "edit" && initialData?.id
      ? `/whatsapp/templates/${initialData.id}`
      : "/whatsapp/templates";
  const isPending = createTemplate.isPending || updateTemplate.isPending;
  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initial),
    [form, initial],
  );

  // Closing the tab or reloading with unsaved edits asks first.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saved.current) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const errors: Partial<Record<FieldKey, string>> = {
    displayName: !form.displayName.trim()
      ? "Give the template a name."
      : !form.name
        ? "Use at least one letter or number."
        : undefined,
    channelId: !form.channelId
      ? "Pick the WhatsApp number this template belongs to."
      : undefined,
    bodyText: !form.bodyText.trim()
      ? "Write the message customers will receive."
      : undefined,
  };
  const errorCount = Object.values(errors).filter(Boolean).length;
  const errorFor = (key: FieldKey) =>
    submitted || touched[key] ? errors[key] : undefined;
  const touch = (key: FieldKey) =>
    setTouched((t) => (t[key] ? t : { ...t, [key]: true }));

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const handleBodyChange = (text: string) => {
    const vars = extractVariables(text);
    setForm((f) => ({
      ...f,
      bodyText: text,
      bodyVariables: vars,
      bodySample: vars.reduce(
        (acc, v) => ({ ...acc, [v]: f.bodySample[v] || "" }),
        {},
      ),
    }));
  };

  // Inserts at the caret instead of always appending, then puts the caret after the token.
  const insertVariable = (varName: string) => {
    const el = bodyRef.current;
    const token = `{{${varName}}}`;
    const start = el?.selectionStart ?? form.bodyText.length;
    const end = el?.selectionEnd ?? form.bodyText.length;
    handleBodyChange(
      form.bodyText.slice(0, start) + token + form.bodyText.slice(end),
    );
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const handleHeaderMediaUpload = (file: File) => {
    setUploadError(null);
    uploadMedia.mutate(
      { file, headerType: form.headerType },
      {
        onSuccess: (res: ApiResult<{ url: string; handle: string }>) => {
          const url = unwrap(res)?.url || "";
          const handle = unwrap(res)?.handle || "";
          setForm((f) => ({
            ...f,
            headerMediaUrl: url,
            headerMediaHandle: handle,
          }));
          setUploadedName(file.name);
          toast.success(
            handle
              ? "Media uploaded and ready for Meta."
              : "Media uploaded. Meta gets its copy when you submit.",
          );
        },
        onError: (e) =>
          setUploadError(errorMessage(e, "Upload failed. Try another file.")),
      },
    );
  };

  const addButton = (type: TemplateButton["type"]) => {
    if (form.buttons.length >= MAX_BUTTONS) return;
    setForm((f) => ({
      ...f,
      buttons: [...f.buttons, { type, text: "", url: "", phone_number: "" }],
    }));
  };

  const updateButton = (
    index: number,
    field: keyof TemplateButton,
    value: string,
  ) => {
    setForm((f) => {
      const btns = [...f.buttons];
      btns[index] = { ...btns[index], [field]: value };
      return { ...f, buttons: btns };
    });
  };

  const removeButton = (index: number) => {
    setForm((f) => ({
      ...f,
      buttons: f.buttons.filter((_, i) => i !== index),
    }));
  };

  const handleSubmit = () => {
    setSubmitted(true);
    const firstInvalid = (
      ["displayName", "channelId", "bodyText"] as FieldKey[]
    ).find((k) => errors[k]);
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      toast.error(
        errorCount === 1
          ? "One field needs attention."
          : `${errorCount} fields need attention.`,
      );
      return;
    }

    const isMedia = MEDIA_HEADERS.includes(form.headerType);
    const payload = {
      ...form,
      headerType: form.headerType === "NONE" ? undefined : form.headerType,
      headerText: form.headerType === "TEXT" ? form.headerText : undefined,
      headerMediaUrl: isMedia ? form.headerMediaUrl : undefined,
      headerMediaHandle:
        isMedia && form.headerMediaHandle ? form.headerMediaHandle : undefined,
      buttons: form.buttons.filter((b) => b.text),
    };

    const done = (message: string, id?: string) => {
      saved.current = true;
      toast.success(message);
      queryClient.invalidateQueries({ queryKey: ["broadcast-templates"] });
      router.push(id ? `/whatsapp/templates/${id}` : "/whatsapp/templates");
    };

    if (mode === "create") {
      createTemplate.mutate(payload, {
        onSuccess: (res: ApiResult<{ id: string }>) =>
          done("Template saved as a draft.", unwrap(res)?.id),
        onError: (e) =>
          toast.error(errorMessage(e, "Couldn't create the template.")),
      });
    } else {
      updateTemplate.mutate(
        { id: initialData!.id, ...payload },
        {
          onSuccess: () => done("Template updated.", initialData!.id),
          onError: (e) =>
            toast.error(errorMessage(e, "Couldn't save your changes.")),
        },
      );
    }
  };

  const leave = (href: string) => {
    if (isDirty && !isPending) setLeaveTo(href);
    else router.push(href);
  };

  const isMediaHeader = MEDIA_HEADERS.includes(form.headerType);
  const missingSamples = form.bodyVariables.filter(
    (v) => !form.bodySample[v]?.trim(),
  ).length;
  const mediaName =
    uploadedName ||
    (form.headerMediaUrl
      ? decodeURIComponent(form.headerMediaUrl.split("/").pop() || "")
      : "");

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        breadcrumbs={
          // Client-side navigation skips beforeunload, so the back link asks here instead.
          <span
            onClickCapture={(e) => {
              if (isDirty && !isPending) {
                e.preventDefault();
                setLeaveTo(backHref);
              }
            }}
          >
            <BackLink
              href={backHref}
              label={mode === "edit" ? "Template" : "Templates"}
            />
          </span>
        }
        title={
          mode === "create" ? (
            "New template"
          ) : (
            <span className="flex flex-wrap items-center gap-3">
              Edit template
              {initialData?.status ? (
                <StatusBadge status={initialData.status} className="text-sm" />
              ) : null}
            </span>
          )
        }
        description={
          mode === "create"
            ? "Build the message, check the preview, then save it as a draft to submit to Meta."
            : "Changes are saved to the draft. Submit it to Meta again once you're done."
        }
        className="pb-0"
      />

      {mode === "edit" &&
      initialData?.status === "REJECTED" &&
      initialData?.metaRejectionReason ? (
        <div
          className="border-destructive/30 bg-destructive/5 flex gap-3 rounded-xl border p-4"
          role="alert"
        >
          <Icon
            icon="lucide:circle-alert"
            className="text-destructive mt-0.5 size-4 shrink-0"
            aria-hidden
          />
          <div className="flex flex-col gap-1">
            <p className="text-destructive text-sm font-medium">
              Meta rejected the last version
            </p>
            <p className="text-destructive/90 text-sm">
              {initialData.metaRejectionReason}
            </p>
          </div>
        </div>
      ) : null}

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit();
        }}
        className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"
      >
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard
            title="Basics"
            description="How the template is named, sorted and sent"
          >
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field
                id="displayName"
                label="Template name"
                required
                error={errorFor("displayName")}
                hint={
                  form.name ? (
                    <>
                      Sent to Meta as{" "}
                      <code className="bg-muted rounded px-1 py-0.5">
                        {form.name}
                      </code>
                    </>
                  ) : (
                    "Meta gets a lowercase, underscore-only version of this name."
                  )
                }
                className="sm:col-span-2"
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
                  placeholder="e.g. October promo 2025"
                  aria-invalid={!!errorFor("displayName")}
                  aria-describedby={
                    errorFor("displayName") ? "displayName-error" : undefined
                  }
                />
              </Field>

              <Field
                id="category"
                label="Category"
                required
                hint="Meta prices and reviews each category differently."
              >
                <Select
                  value={form.category}
                  onValueChange={(v) => set("category", v as Category)}
                >
                  <SelectTrigger id="category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MARKETING">Marketing</SelectItem>
                    <SelectItem value="UTILITY">Utility</SelectItem>
                    <SelectItem value="AUTHENTICATION">
                      Authentication
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field id="language" label="Language">
                <Select
                  value={form.language}
                  onValueChange={(v) => set("language", v)}
                >
                  <SelectTrigger id="language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="id">Indonesian (ID)</SelectItem>
                    <SelectItem value="en">English (EN)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field
                id="channelId"
                label="WhatsApp number"
                required
                error={errorFor("channelId")}
                hint={
                  !channelsLoading && channels.length === 0 ? (
                    <>
                      No WhatsApp number is connected yet.{" "}
                      <Link
                        href="/accounts"
                        className="text-primary font-medium underline-offset-4 hover:underline"
                      >
                        Connect one
                      </Link>
                    </>
                  ) : undefined
                }
                className="sm:col-span-2"
              >
                <Select
                  value={form.channelId}
                  onValueChange={(v) => {
                    set("channelId", v);
                    touch("channelId");
                  }}
                  disabled={channelsLoading}
                >
                  <SelectTrigger
                    id="channelId"
                    aria-invalid={!!errorFor("channelId")}
                    aria-describedby={
                      errorFor("channelId") ? "channelId-error" : undefined
                    }
                    className={cn(
                      errorFor("channelId") && "border-destructive",
                    )}
                  >
                    <SelectValue
                      placeholder={
                        channelsLoading
                          ? "Loading numbers…"
                          : "Select a WhatsApp number"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {channels.map((ch) => (
                      <SelectItem key={ch.id} value={ch.id}>
                        <span className="inline-flex items-center gap-2">
                          <Icon
                            icon="logos:whatsapp-icon"
                            className="size-3.5"
                            aria-hidden
                          />
                          {ch.name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </SectionCard>

          <SectionCard
            title="Header"
            description="Optional. A title line or media shown above the message"
          >
            <div className="flex flex-col gap-5">
              <ToggleGroup
                type="single"
                variant="outline"
                value={form.headerType}
                onValueChange={(v) => {
                  if (v) set("headerType", v as HeaderType);
                }}
                aria-label="Header type"
                className="flex-wrap justify-start"
              >
                {HEADER_OPTIONS.map((o) => (
                  <ToggleGroupItem
                    key={o.value}
                    value={o.value}
                    className="gap-1.5 px-3"
                  >
                    <Icon icon={o.icon} className="size-4" aria-hidden />
                    {o.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>

              {form.headerType === "TEXT" ? (
                <Field
                  id="headerText"
                  label="Header text"
                  counter={{ value: form.headerText.length, max: SHORT_LIMIT }}
                >
                  <Input
                    id="headerText"
                    value={form.headerText}
                    onChange={(e) => set("headerText", e.target.value)}
                    placeholder="e.g. Special offer for you"
                    maxLength={SHORT_LIMIT}
                  />
                </Field>
              ) : null}

              {isMediaHeader ? (
                <Field
                  id="headerMedia"
                  label={`Header ${form.headerType.toLowerCase()}`}
                  error={uploadError ?? undefined}
                  hint={
                    form.headerMediaUrl
                      ? undefined
                      : "Meta needs a sample file to review a media header."
                  }
                >
                  <div className="flex flex-col gap-3 rounded-lg border border-dashed p-4 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-md">
                        <Icon
                          icon={
                            uploadMedia.isPending
                              ? "lucide:loader-2"
                              : form.headerMediaUrl
                                ? "lucide:check"
                                : (HEADER_OPTIONS.find(
                                    (o) => o.value === form.headerType,
                                  )?.icon ?? "lucide:file")
                          }
                          className={cn(
                            "text-muted-foreground size-4",
                            uploadMedia.isPending && "animate-spin",
                          )}
                          aria-hidden
                        />
                      </span>
                      <div className="flex min-w-0 flex-col" role="status">
                        <span className="truncate text-sm font-medium">
                          {uploadMedia.isPending
                            ? "Uploading…"
                            : form.headerMediaUrl
                              ? mediaName || "Media uploaded"
                              : "No file yet"}
                        </span>
                        <span className="text-muted-foreground text-xs">
                          {form.headerType === "DOCUMENT"
                            ? "PDF, up to 16 MB"
                            : form.headerType === "VIDEO"
                              ? "MP4 video, up to 16 MB"
                              : "JPG or PNG image, up to 5 MB"}
                        </span>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadMedia.isPending}
                      onClick={() => fileRef.current?.click()}
                    >
                      <Icon
                        icon="lucide:upload"
                        className="size-4"
                        aria-hidden
                      />
                      {form.headerMediaUrl ? "Replace file" : "Upload file"}
                    </Button>
                    <input
                      ref={fileRef}
                      id="headerMedia"
                      type="file"
                      tabIndex={-1}
                      aria-hidden
                      accept={MEDIA_ACCEPT[form.headerType]}
                      className="sr-only"
                      disabled={uploadMedia.isPending}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleHeaderMediaUpload(file);
                        e.target.value = "";
                      }}
                    />
                  </div>
                </Field>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard
            title="Body & variables"
            description="The main message. Variables are filled per customer when you send"
          >
            <div className="flex flex-col gap-5">
              <Field
                id="bodyText"
                label="Message"
                required
                error={errorFor("bodyText")}
                counter={{ value: form.bodyText.length, max: BODY_LIMIT }}
                hint={
                  form.bodyText.length > BODY_LIMIT
                    ? `Meta allows up to ${BODY_LIMIT} characters. Shorten the message before submitting.`
                    : "Wrap a word in double braces, like {{name}}, to make it a variable."
                }
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-muted-foreground text-xs">Insert</span>
                  {QUICK_VARIABLES.map((v) => (
                    <Button
                      key={v}
                      type="button"
                      variant="outline"
                      size="xs"
                      className="h-6 font-mono text-xs"
                      onClick={() => insertVariable(v)}
                    >
                      {`{{${v}}}`}
                    </Button>
                  ))}
                </div>
                <Textarea
                  id="bodyText"
                  ref={bodyRef}
                  value={form.bodyText}
                  onChange={(e) => handleBodyChange(e.target.value)}
                  onBlur={() => touch("bodyText")}
                  placeholder="Hi {{name}}, we have something new for you…"
                  rows={6}
                  className="resize-y text-sm leading-relaxed"
                  aria-invalid={!!errorFor("bodyText")}
                  aria-describedby={
                    errorFor("bodyText") ? "bodyText-error" : undefined
                  }
                />
              </Field>

              {form.bodyVariables.length > 0 ? (
                <div className="bg-muted/30 flex flex-col gap-3 rounded-lg border p-4">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">Sample values</span>
                    <span className="text-muted-foreground text-xs">
                      Meta reviews the template with these examples.
                      {missingSamples > 0
                        ? ` ${missingSamples} still empty.`
                        : ""}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {form.bodyVariables.map((v) => (
                      <div key={v} className="flex items-center gap-2">
                        <Label
                          htmlFor={`sample-${v}`}
                          className="min-w-20 shrink-0"
                        >
                          <code className="bg-muted rounded px-1.5 py-1 text-xs font-normal">{`{{${v}}}`}</code>
                        </Label>
                        <Input
                          id={`sample-${v}`}
                          value={form.bodySample[v] || ""}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              bodySample: {
                                ...f.bodySample,
                                [v]: e.target.value,
                              },
                            }))
                          }
                          placeholder={`Example ${v}`}
                          className="h-9"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard
            title="Footer & buttons"
            description="Optional. A small note under the message and up to 10 buttons"
          >
            <div className="flex flex-col gap-5">
              <Field
                id="footerText"
                label="Footer"
                counter={{ value: form.footerText.length, max: SHORT_LIMIT }}
              >
                <Input
                  id="footerText"
                  value={form.footerText}
                  onChange={(e) => set("footerText", e.target.value)}
                  placeholder="e.g. Reply STOP to unsubscribe"
                  maxLength={SHORT_LIMIT}
                />
              </Field>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Buttons</span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {form.buttons.length} / {MAX_BUTTONS}
                  </span>
                </div>

                {form.buttons.map((btn, i) => (
                  <div
                    key={i}
                    className="flex flex-col gap-2 rounded-lg border p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium">
                        <Icon
                          icon={BUTTON_META[btn.type].icon}
                          className="size-3.5"
                          aria-hidden
                        />
                        {BUTTON_META[btn.type].label}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="text-muted-foreground hover:text-destructive size-7 p-0"
                        onClick={() => removeButton(i)}
                        aria-label={`Remove button ${i + 1}`}
                      >
                        <Icon icon="lucide:x" className="size-4" aria-hidden />
                      </Button>
                    </div>
                    <div
                      className={cn(
                        "grid grid-cols-1 gap-2",
                        btn.type !== "QUICK_REPLY" && "sm:grid-cols-2",
                      )}
                    >
                      <Input
                        value={btn.text}
                        onChange={(e) =>
                          updateButton(i, "text", e.target.value)
                        }
                        placeholder="Button label"
                        aria-label={`Button ${i + 1} label`}
                        className="h-9"
                      />
                      {btn.type === "URL" ? (
                        <Input
                          type="url"
                          value={btn.url || ""}
                          onChange={(e) =>
                            updateButton(i, "url", e.target.value)
                          }
                          placeholder="https://example.com"
                          aria-label={`Button ${i + 1} link`}
                          className="h-9"
                        />
                      ) : null}
                      {btn.type === "PHONE_NUMBER" ? (
                        <Input
                          type="tel"
                          value={btn.phone_number || ""}
                          onChange={(e) =>
                            updateButton(i, "phone_number", e.target.value)
                          }
                          placeholder="+628123456789"
                          aria-label={`Button ${i + 1} phone number`}
                          className="h-9"
                        />
                      ) : null}
                    </div>
                    {!btn.text.trim() ? (
                      <p className="text-muted-foreground text-xs">
                        Buttons without a label are left out when you save.
                      </p>
                    ) : null}
                  </div>
                ))}

                {form.buttons.length < MAX_BUTTONS ? (
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(BUTTON_META) as TemplateButton["type"][]).map(
                      (type) => (
                        <Button
                          key={type}
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => addButton(type)}
                        >
                          <Icon
                            icon="lucide:plus"
                            className="size-4"
                            aria-hidden
                          />
                          {BUTTON_META[type].label}
                        </Button>
                      ),
                    )}
                  </div>
                ) : (
                  <p className="text-muted-foreground text-xs">
                    You&apos;ve reached the 10-button limit.
                  </p>
                )}
              </div>
            </div>
          </SectionCard>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <PreviewCard
            note={
              form.bodyVariables.length > 0 ? (
                <p className="text-muted-foreground text-xs">
                  Variables show their sample value, or [name] when empty.
                </p>
              ) : null
            }
          >
            <MessagePreview
              headerType={form.headerType}
              headerText={form.headerText}
              headerMediaUrl={form.headerMediaUrl}
              body={fillSamples(form.bodyText, form.bodySample)}
              footer={form.footerText}
              buttons={form.buttons}
            />
          </PreviewCard>
        </div>

        <div className="bg-card/95 supports-backdrop-filter:bg-card/80 sticky bottom-4 z-10 flex flex-col gap-3 rounded-xl border px-4 py-3 shadow-sm backdrop-blur sm:flex-row sm:items-center sm:justify-between lg:col-span-2">
          <p
            className="text-muted-foreground flex items-center gap-1.5 text-xs"
            role="status"
          >
            {submitted && errorCount > 0 ? (
              <>
                <Icon
                  icon="lucide:circle-alert"
                  className="text-destructive size-3.5"
                  aria-hidden
                />
                <span className="text-destructive">
                  {errorCount === 1
                    ? "1 field needs attention"
                    : `${errorCount} fields need attention`}
                </span>
              </>
            ) : isDirty ? (
              <>
                <span
                  className="bg-warning size-1.5 rounded-full"
                  aria-hidden
                />
                Unsaved changes
              </>
            ) : mode === "create" ? (
              "Saves as a draft. You submit it to Meta on the next page."
            ) : (
              "No changes yet"
            )}
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => leave(backHref)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                isPending ||
                uploadMedia.isPending ||
                (mode === "edit" && !isDirty)
              }
            >
              <Icon
                icon={isPending ? "lucide:loader-2" : "lucide:save"}
                className={cn("size-4", isPending && "animate-spin")}
                aria-hidden
              />
              {isPending
                ? "Saving…"
                : mode === "create"
                  ? "Save draft"
                  : "Save changes"}
            </Button>
          </div>
        </div>
      </form>

      <AlertDialog
        open={!!leaveTo}
        onOpenChange={(open) => !open && setLeaveTo(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              What you changed on this template will be lost. This can&apos;t be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                saved.current = true;
                if (leaveTo) router.push(leaveTo);
              }}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
