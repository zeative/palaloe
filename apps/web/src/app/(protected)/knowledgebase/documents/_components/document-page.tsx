"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { useAiOff } from "@/components/onboarding/ai-off-notice";
import { OutLink } from "@/components/out-link";
import { Page } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { hostOf, placeOf } from "@/components/service";
import { StatusGlyph } from "@/components/status";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { inWords, t } from "@/i18n";
import {
  createKnowledgeDocument,
  updateKnowledgeDocument,
} from "@/services/knowledge-document";
import type { TCrmPage } from "@palaloe/contracts";
import { UPLOAD_TYPES } from "@/services/upload";
import { cn } from "@/utils/classname";
import {
  ACCEPTED,
  FILE_KINDS,
  type TFileKind,
  type TProgress,
  kindOf,
  readFile,
} from "@/utils/read-file";
import { useKnowledgeActions } from "../../_components/actions";
import {
  KB_KEY,
  errorMessage,
  fieldErrors,
  useKnowledgeEntry,
  useLookAtPage,
  type KnowledgeEntry,
} from "../../_components/api";
import {
  KnowledgeFiles,
  useKnowledgeFiles,
} from "../../_components/knowledge-files";
import { EntryStatus } from "../../_components/parts";

const schema = z.object({
  title: z.string().trim().min(1, "Give the document a title."),
  content: z.string().trim().min(1, "Add the text the AI should learn from."),
  isActive: z.boolean(),
});
type Values = z.infer<typeof schema>;

type FileState =
  | { stage: "idle" }
  | {
      stage: "reading";
      name: string;
      size: number;
      ext: TFileKind;
      progress: TProgress | null;
    }
  | {
      stage: "done";
      name: string;
      size: number;
      ext: TFileKind;
      chars: number;
      pages: number | null;
    }
  | { stage: "error"; name: string; message: string };

const BACK = inWords(() => ({
  href: "/knowledgebase/documents",
  label: t("Documents"),
}));
const DOCUMENT_MAX = 100_000;

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center text-right">{children}</span>
    </div>
  );
}

/** One document, open to be read and written like a page. */
function DocumentEditor({ entry }: { entry: KnowledgeEntry | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isEdit = entry !== null;
  const aiOff = useAiOff();
  const actions = useKnowledgeActions("document", {
    onDeleted: () => router.push(BACK().href),
  });
  const [file, setFile] = useState<FileState>({ stage: "idle" });
  /** The page its words come from. They are changed there, and not here. */
  const [page, setPage] = useState<string | null>(entry?.url ?? null);
  const [confirmOwn, setConfirmOwn] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const files = useKnowledgeFiles(entry?.files ?? []);
  /** The one it was read from: the AI only sends it when someone says so. */
  const [original, setOriginal] = useState<File | null>(null);
  // Ignores an extraction that finishes after another file was picked.
  const extractToken = useRef(0);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: entry
      ? { title: entry.title, content: entry.content, isActive: entry.isActive }
      : { title: "", content: "", isActive: true },
  });
  /** What is on its page is on the way, and will stand here in a moment. */
  const [isLooking, setIsLooking] = useState(false);
  const reading = file.stage === "reading" || isLooking;
  const { dirtyFields } = form.formState;
  const isDirty = form.formState.isDirty || files.isDirty;
  const [content, isActive] = useWatch({
    control: form.control,
    name: ["content", "isActive"],
  });

  // Read again meanwhile: these are its words now, and nobody is writing others.
  const words = entry?.content;
  useEffect(() => {
    if (words === undefined || form.formState.dirtyFields.content) return;
    form.resetField("content", { defaultValue: words });
  }, [words, form]);

  useEffect(() => {
    if (!isDirty || saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty, saving]);

  const handleFile = async (picked: File) => {
    const ext = kindOf(picked.name);
    if (!ext) {
      setFile({
        stage: "error",
        name: picked.name,
        message: t("Use a PDF, Word, Excel, CSV or text file, or a photo."),
      });
      return;
    }
    const token = ++extractToken.current;
    setPage(null);
    setOriginal(picked);
    setFile({
      stage: "reading",
      name: picked.name,
      size: picked.size,
      ext,
      progress: null,
    });
    try {
      const { text, pages } = await readFile(picked, (progress) => {
        if (token === extractToken.current) {
          setFile({
            stage: "reading",
            name: picked.name,
            size: picked.size,
            ext,
            progress,
          });
        }
      });
      if (token !== extractToken.current) return;
      if (!form.getValues("title").trim()) {
        form.setValue("title", picked.name.replace(/\.[^.]+$/, ""), {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      form.setValue("content", text, {
        shouldDirty: true,
        shouldValidate: true,
      });
      setFile({
        stage: "done",
        name: picked.name,
        size: picked.size,
        ext,
        chars: text.length,
        pages,
      });
    } catch (e) {
      if (token !== extractToken.current) return;
      setFile({
        stage: "error",
        name: picked.name,
        message: errorMessage(e, t("Couldn't read this file.")),
      });
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    if (files.isNameless) {
      toast.error(t("Say what each file is, so the AI knows when to send it"));
      return;
    }
    setSaving(true);
    try {
      if (!entry) {
        const res = await createKnowledgeDocument({
          title: values.title.trim(),
          ...(page ? { url: page } : { content: values.content }),
          type: "DOCUMENT",
          files: files.value,
          isActive: values.isActive,
        });
        form.reset(values);
        await queryClient.invalidateQueries({ queryKey: KB_KEY });
        router.replace(
          res.content?.id ? `${BACK().href}/${res.content.id}` : BACK().href,
        );
        return;
      }
      // Only what changed: new words make the server read all of it again.
      const patch: {
        title?: string;
        content?: string;
        files?: KnowledgeEntry["files"];
      } = {};
      if (files.isDirty) patch.files = files.value;
      if (dirtyFields.title) patch.title = values.title.trim();
      if (dirtyFields.content) patch.content = values.content;
      await updateKnowledgeDocument(entry.id, patch);
      form.reset(values);
      await queryClient.invalidateQueries({ queryKey: KB_KEY });
      toast.success(t("Saved"));
    } catch (e) {
      for (const err of fieldErrors(e)) {
        if (err.field === "title" || err.field === "content")
          form.setError(err.field, { message: err.message });
      }
      toast.error(errorMessage(e, t("Couldn't save the document.")));
    } finally {
      setSaving(false);
    }
  });

  /** Its words stay, and are written here from now on. */
  const letGo = async () => {
    if (!entry) return;
    try {
      await updateKnowledgeDocument(entry.id, { url: null });
      setPage(null);
      await queryClient.invalidateQueries({ queryKey: KB_KEY });
    } catch (e) {
      toast.error(errorMessage(e, t("Couldn't change the document.")));
    } finally {
      setConfirmOwn(false);
    }
  };

  /** Said at once, not saved with the words. */
  const toggle = async (next: boolean) => {
    form.setValue("isActive", next, { shouldDirty: !isEdit });
    if (!entry) return;
    try {
      await updateKnowledgeDocument(entry.id, { isActive: next });
      form.resetField("isActive", { defaultValue: next });
      await queryClient.invalidateQueries({ queryKey: KB_KEY });
    } catch (e) {
      form.setValue("isActive", !next);
      toast.error(errorMessage(e, t("Couldn't change the document.")));
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={onSubmit} noValidate className="contents">
        <Page
          back={BACK()}
          title={entry?.title ?? t("New document")}
          actions={
            entry ? (
              <RowMenu label={t("More actions")}>
                {entry.vectorStatus !== "PENDING" && !aiOff ? (
                  <>
                    <DropdownMenuItem
                      onSelect={() => actions.reindex(entry)}
                      disabled={actions.isReindexing(entry.id)}
                    >
                      <Icon
                        icon="solar:refresh-linear"
                        className="size-4"
                        aria-hidden
                      />
                      {t("Read again")}
                    </DropdownMenuItem>
                    {page ? null : <DropdownMenuSeparator />}
                  </>
                ) : null}
                {page ? (
                  <>
                    <DropdownMenuItem onSelect={() => setConfirmOwn(true)}>
                      <Icon
                        icon="solar:pen-linear"
                        className="size-4"
                        aria-hidden
                      />
                      {t("Write it here instead")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                ) : null}
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => actions.askDelete(entry)}
                >
                  <Icon
                    icon="solar:trash-bin-minimalistic-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Delete")}
                </DropdownMenuItem>
              </RowMenu>
            ) : (
              <Button
                type="submit"
                size="sm"
                isLoading={saving}
                disabled={reading || files.isUploading}
              >
                {t("Add")}
              </Button>
            )
          }
          asideClassName="px-(--gutter) lg:px-6"
          aside={
            <div className="flex flex-col py-6 lg:sticky lg:top-14 lg:py-9">
              <Fact label={t("The AI uses it")}>
                <Switch
                  checked={isActive}
                  onCheckedChange={(next) => void toggle(next)}
                  aria-label={t("The AI uses this document")}
                />
              </Fact>
              {entry ? (
                <Fact label={t("Status")}>
                  <EntryStatus status={entry.vectorStatus} />
                </Fact>
              ) : null}
              <Fact label={t("Length")}>
                <span
                  className={cn(
                    "tabular-nums",
                    !page &&
                      content.length > DOCUMENT_MAX &&
                      "text-destructive",
                  )}
                >
                  {t("{n} characters", { n: content.length })}
                </span>
              </Fact>
              {entry && page ? (
                <Fact label={t("Page")}>
                  <OutLink href={page}>{hostOf(page)}</OutLink>
                </Fact>
              ) : null}
              {entry && page ? (
                <Fact label={t("Looked at")}>
                  {entry.readProblem ? (
                    <span
                      title={entry.readProblem}
                      className="flex min-w-0 items-center gap-1.5"
                    >
                      <StatusGlyph shape="failed" className="size-3.5" />
                      <span className="line-clamp-2">{entry.readProblem}</span>
                    </span>
                  ) : (
                    <Time value={entry.readAt} />
                  )}
                </Fact>
              ) : null}
              {entry ? (
                <Fact label={t("Changed")}>
                  <Time value={entry.updatedAt} />
                </Fact>
              ) : null}
              <div className="flex flex-col gap-2 pt-3">
                <span className="text-muted-foreground text-sm">
                  {t("The AI can send")}
                </span>
                <KnowledgeFiles files={files} disabled={saving} />
              </div>
            </div>
          }
        >
          <div className="mx-auto flex w-full max-w-[44rem] flex-1 flex-col gap-5 px-(--gutter) pt-6 pb-20 sm:px-10 lg:pt-9">
            {isEdit ? null : (
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  disabled={saving || reading}
                  onClick={() => inputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!reading) setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const dropped = e.dataTransfer.files?.[0];
                    if (dropped && !reading) void handleFile(dropped);
                  }}
                  className={cn(
                    "focus-visible:ring-ring/50 flex h-20 items-center justify-center gap-2 rounded-xl border border-dashed text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none",
                    dragging
                      ? "border-foreground bg-accent"
                      : "texture-dots border-input text-muted-foreground hover:border-subtle-foreground/60 hover:text-foreground",
                  )}
                >
                  <Icon
                    icon="solar:file-send-linear"
                    className="size-[1.125rem]"
                    aria-hidden
                  />
                  {dragging ? (
                    t("Drop it")
                  ) : (
                    <>
                      <span className="max-md:hidden">
                        {t("Drop a file or a photo, or write below")}
                      </span>
                      <span className="md:hidden">
                        {t("Pick a file or a photo")}
                      </span>
                    </>
                  )}
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  accept={ACCEPTED}
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    e.target.value = "";
                    if (picked) void handleFile(picked);
                  }}
                />
                <FromPage
                  page={page}
                  disabled={saving || reading}
                  onLook={setIsLooking}
                  onRead={({ url, title, text }) => {
                    // Whatever was being read from a file is not wanted any more.
                    extractToken.current++;
                    setFile({ stage: "idle" });
                    setPage(url);
                    if (!form.getValues("title").trim()) {
                      form.setValue("title", title, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }
                    form.setValue("content", text, {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                  }}
                  onLetGo={() => setPage(null)}
                />
                <FileStatus
                  file={file}
                  onLetSend={
                    original && UPLOAD_TYPES.includes(original.type as never)
                      ? () => {
                          void files.add([original]);
                          setOriginal(null);
                        }
                      : undefined
                  }
                />
              </div>
            )}
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem className="gap-0">
                  <FormLabel className="sr-only">{t("Title")}</FormLabel>
                  <FormControl>
                    <input
                      {...field}
                      placeholder={t("Title")}
                      autoComplete="off"
                      disabled={saving}
                      className="font-display placeholder:text-subtle-foreground/60 w-full bg-transparent text-[1.75rem] leading-10 font-bold tracking-[-0.03em] outline-none"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="content"
              render={({ field }) => (
                <FormItem className="gap-1">
                  <FormLabel className="sr-only">{t("Content")}</FormLabel>
                  <FormControl>
                    <textarea
                      {...field}
                      placeholder={t("What the AI should know")}
                      readOnly={reading || page !== null}
                      disabled={saving}
                      className={cn(
                        "placeholder:text-subtle-foreground/70 touch:text-base field-sizing-content min-h-64 w-full resize-none bg-transparent text-[0.9375rem] leading-7 outline-none",
                        page && "text-muted-foreground",
                      )}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {entry ? (
              <SaveBar
                show={isDirty}
                saving={saving}
                onDiscard={() => {
                  form.reset();
                  files.set(entry.files);
                }}
              />
            ) : null}
          </div>
        </Page>
      </form>
      {actions.dialogs}
      <ConfirmDialog
        open={confirmOwn}
        onOpenChange={setConfirmOwn}
        title={t("Write it here instead?")}
        description={t("It keeps these words, and no longer follows the page.")}
        confirmLabel={t("Write it here")}
        onConfirm={letGo}
      />
    </Form>
  );
}

export function EditDocument({ id }: { id: string }) {
  const { data, isLoading, isError, error, refetch } = useKnowledgeEntry(id);
  if (isLoading)
    return (
      <Page back={BACK()} title={t("Document")}>
        <div
          className="mx-auto flex w-full max-w-[44rem] flex-col gap-4 px-10 pt-9"
          aria-busy="true"
        >
          <Skeleton className="mb-2 h-8 w-64" />
          {["w-full", "w-11/12", "w-full", "w-2/3"].map((width, i) => (
            <Skeleton key={i} className={cn("h-4", width)} />
          ))}
        </div>
      </Page>
    );
  if (!data || data.type !== "DOCUMENT") {
    const gone = (error as { status?: number } | null)?.status === 404;
    return (
      <Page back={BACK()} title={t("Document")}>
        {isError && !gone ? (
          <ErrorState
            title={t("Couldn't load this document")}
            onRetry={() => void refetch()}
          />
        ) : (
          <EmptyState
            icon={<Icon icon="solar:file-x-bold-duotone" aria-hidden />}
            title={t("This document is gone")}
            action={{ label: t("All documents"), href: BACK().href }}
          />
        )}
      </Page>
    );
  }
  return <DocumentEditor key={data.id} entry={data} />;
}

export const NewDocument = () => <DocumentEditor entry={null} />;

function FileStatus({
  file,
  onLetSend,
}: {
  file: FileState;
  onLetSend?: () => void;
}) {
  if (file.stage === "idle") return null;
  if (file.stage === "error")
    return (
      <p role="alert" className="text-destructive text-xs">
        {file.name}: {file.message}
      </p>
    );
  const { progress } = file.stage === "reading" ? file : {};
  return (
    <div aria-live="polite" className="flex flex-col gap-1.5">
      <p className="flex items-center gap-2 text-xs">
        <Icon
          icon={FILE_KINDS[file.ext].icon}
          className="text-muted-foreground size-3.5 shrink-0"
          aria-hidden
        />
        <span className="min-w-0 truncate font-medium">{file.name}</span>
        <span className="text-subtle-foreground ml-auto shrink-0 tabular-nums">
          {file.stage === "done"
            ? t("{n} characters", { n: file.chars })
            : progress
              ? t("Page {page} of {pages}", {
                  page: progress.page,
                  pages: progress.pages,
                })
              : t("Reading…")}
        </span>
      </p>
      {file.stage === "done" && onLetSend ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="self-start"
          onClick={onLetSend}
        >
          <Icon icon="solar:plain-linear" className="size-3.5" aria-hidden />
          {t("Let the AI send this file")}
        </Button>
      ) : null}
      {progress ? (
        <Progress
          value={Math.round((progress.page / progress.pages) * 100)}
          className="h-1"
          aria-label={t("Reading")}
        />
      ) : null}
    </div>
  );
}

/** Instead of a file: a page, which is read again by itself every hour. */
function FromPage({
  page,
  disabled,
  onLook,
  onRead,
  onLetGo,
}: {
  page: string | null;
  disabled: boolean;
  onLook: (isLooking: boolean) => void;
  onRead: (found: TCrmPage) => void;
  onLetGo: () => void;
}) {
  const [url, setUrl] = useState("");
  const look = useLookAtPage();
  const read = () => {
    if (!url.trim() || look.isPending) return;
    onLook(true);
    look.mutate(url, {
      onSuccess: onRead,
      onSettled: () => onLook(false),
    });
  };
  if (page)
    return (
      <p className="flex min-h-9 items-center gap-2 text-sm">
        <Icon
          icon="solar:global-linear"
          className="text-muted-foreground size-4 shrink-0"
          aria-hidden
        />
        <span className="min-w-0 truncate font-medium">{placeOf(page)}</span>
        <span className="text-subtle-foreground shrink-0 text-xs">
          {t("Read again every hour")}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t("Another page")}
          className="text-subtle-foreground ml-auto"
          onClick={onLetGo}
        >
          <Icon icon="solar:close-linear" aria-hidden />
        </Button>
      </p>
    );
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <Input
          type="url"
          inputMode="url"
          value={url}
          disabled={disabled}
          aria-label={t("Address of a page")}
          aria-invalid={look.isError}
          placeholder={t("Or a web address")}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(event) => {
            setUrl(event.target.value);
            look.reset();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            // It reads the page, and does not add the document yet.
            event.preventDefault();
            read();
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="shrink-0"
          disabled={disabled || !url.trim()}
          isLoading={look.isPending}
          onClick={read}
        >
          {t("Read|have the AI read a web page")}
        </Button>
      </div>
      {look.error ? (
        <p role="alert" className="text-destructive text-xs">
          {look.error.errors?.[0]?.message ?? look.error.message}
        </p>
      ) : null}
    </div>
  );
}
