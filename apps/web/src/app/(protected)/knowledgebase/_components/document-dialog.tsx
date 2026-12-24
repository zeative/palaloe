"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Icon } from "@iconify/react";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  createKnowledgeDocument,
  updateKnowledgeDocument,
} from "@/services/knowledge-document";
import { cn } from "@/utils/classname";
import { KB_KEY, errorMessage, fieldErrors, type KnowledgeEntry } from "./api";
import {
  ACCEPTED_EXTENSIONS,
  FILE_TYPE_META,
  extensionOf,
  extractText,
  formatBytes,
  type AcceptedExtension,
  type ExtractProgress,
} from "./extract-text";

const schema = z.object({
  title: z.string().trim().min(1, "Give the document a title."),
  content: z.string().trim().min(1, "Add the text the AI should learn from."),
  isActive: z.boolean(),
});
type Values = z.infer<typeof schema>;

type Source = "file" | "text";

type FileState =
  | { stage: "idle" }
  | {
      stage: "reading";
      name: string;
      size: number;
      ext: AcceptedExtension;
      progress: ExtractProgress | null;
    }
  | {
      stage: "done";
      name: string;
      size: number;
      ext: AcceptedExtension;
      chars: number;
      pages: number | null;
    }
  | { stage: "error"; name: string; message: string };

const ACCEPT = ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(",");

export function DocumentDialog({
  open,
  entry,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  entry: KnowledgeEntry | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = !!entry;
  const [source, setSource] = useState<Source>(entry ? "text" : "file");
  const [file, setFile] = useState<FileState>({ stage: "idle" });
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // Ignores an extraction that finishes after another file was picked.
  const extractToken = useRef(0);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: entry
      ? { title: entry.title, content: entry.content, isActive: entry.isActive }
      : { title: "", content: "", isActive: true },
  });

  const reading = file.stage === "reading";
  const busy = saving || reading;
  const { dirtyFields } = form.formState;
  const reindexes = isEdit && (!!dirtyFields.title || !!dirtyFields.content);

  const handleFile = async (picked: File) => {
    const ext = extensionOf(picked.name);
    if (!ext) {
      setFile({
        stage: "error",
        name: picked.name,
        message: "Unsupported file type. Use PDF, TXT, MD, CSV or JSON.",
      });
      return;
    }
    const token = ++extractToken.current;
    setFile({
      stage: "reading",
      name: picked.name,
      size: picked.size,
      ext,
      progress: null,
    });
    try {
      const { text, pages } = await extractText(picked, (progress) => {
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
        message: errorMessage(e, "Couldn't read this file."),
      });
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      let id = entry?.id ?? "";
      let reindexed = true;
      if (!entry) {
        const res = await createKnowledgeDocument({
          title: values.title.trim(),
          content: values.content,
          type: "DOCUMENT",
          isActive: values.isActive,
        });
        id = res.content?.id ?? "";
      } else {
        // Send only what changed: any title/content write makes the server re-embed the document.
        const patch: { title?: string; content?: string; isActive?: boolean } =
          {};
        if (dirtyFields.title) patch.title = values.title.trim();
        if (dirtyFields.content) patch.content = values.content;
        if (dirtyFields.isActive) patch.isActive = values.isActive;
        if (Object.keys(patch).length === 0) {
          onOpenChange(false);
          return;
        }
        reindexed = patch.title !== undefined || patch.content !== undefined;
        await updateKnowledgeDocument(entry.id, patch);
      }
      toast.success(
        !entry
          ? "Document added. Indexing it for the AI agent…"
          : reindexed
            ? "Changes saved. Re-indexing the document…"
            : "Changes saved.",
      );
      await queryClient.invalidateQueries({ queryKey: KB_KEY });
      onOpenChange(false);
      if (id) onSaved(id);
    } catch (e) {
      const errs = fieldErrors(e);
      for (const err of errs) {
        if (err.field === "title" || err.field === "content")
          form.setError(err.field, { message: err.message });
      }
      toast.error(errorMessage(e, "Couldn't save the document."));
    } finally {
      setSaving(false);
    }
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent
        className="max-w-2xl"
        onInteractOutside={(e) => busy && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit document" : "New document"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update the text the AI agent searches when it answers."
              : "Upload a file or paste text. The AI agent searches it when answering customers."}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
            {!isEdit ? (
              <Tabs
                value={source}
                onValueChange={(v) => setSource(v as Source)}
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="file" disabled={saving}>
                    <Icon icon="lucide:upload" className="size-4" aria-hidden />
                    Upload file
                  </TabsTrigger>
                  <TabsTrigger value="text" disabled={busy}>
                    <Icon
                      icon="lucide:text-cursor-input"
                      className="size-4"
                      aria-hidden
                    />
                    Write text
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            ) : null}

            {!isEdit && source === "file" ? (
              <div className="flex flex-col gap-3">
                <div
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
                    "flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-8 text-center transition-colors",
                    dragging ? "border-primary bg-primary/5" : "bg-muted/30",
                  )}
                >
                  <Icon
                    icon="lucide:file-up"
                    className="text-muted-foreground size-8"
                    aria-hidden
                  />
                  <p className="text-sm font-medium">
                    Drop a file here, or choose one
                  </p>
                  <p className="text-muted-foreground text-xs">
                    PDF, TXT, MD, CSV or JSON. Text is read in your browser,
                    then you can review it below.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-1"
                    disabled={busy}
                    onClick={() => inputRef.current?.click()}
                  >
                    Choose file
                  </Button>
                  <input
                    ref={inputRef}
                    type="file"
                    accept={ACCEPT}
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden
                    onChange={(e) => {
                      const picked = e.target.files?.[0];
                      e.target.value = "";
                      if (picked) void handleFile(picked);
                    }}
                  />
                </div>
                <FileStatus file={file} />
              </div>
            ) : null}

            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. Membership plans and pricing"
                      disabled={saving}
                      {...field}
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
                <FormItem>
                  <div className="flex items-baseline justify-between gap-3">
                    <FormLabel>Content</FormLabel>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {field.value.length.toLocaleString("en-US")} characters
                    </span>
                  </div>
                  <FormControl>
                    <Textarea
                      placeholder="Paste or write the reference text…"
                      className="max-h-[45vh] min-h-[240px] font-mono text-[13px] leading-relaxed"
                      readOnly={reading}
                      disabled={saving}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Split into chunks and embedded so the AI agent can search
                    it.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="isActive"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between gap-4 rounded-lg border px-4 py-3">
                  <div className="flex flex-col gap-0.5">
                    <FormLabel className="text-sm font-medium">
                      Active
                    </FormLabel>
                    <FormDescription className="text-xs">
                      Inactive documents are removed from the AI&apos;s
                      knowledge until you switch them back on.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      disabled={saving}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <DialogFooter className="flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-muted-foreground text-xs">
                {reindexes
                  ? "Saving re-indexes this document. It's briefly unavailable to the AI agent."
                  : null}
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {saving ? (
                    <Icon
                      icon="lucide:loader-2"
                      className="size-4 animate-spin"
                      aria-hidden
                    />
                  ) : null}
                  {saving
                    ? "Saving…"
                    : isEdit
                      ? "Save changes"
                      : "Add document"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function FileStatus({ file }: { file: FileState }) {
  if (file.stage === "idle") return null;

  if (file.stage === "error") {
    return (
      <div
        className="border-destructive/30 bg-destructive/5 flex gap-2 rounded-lg border px-3 py-2.5 text-sm"
        role="alert"
      >
        <Icon
          icon="lucide:circle-alert"
          className="text-destructive mt-0.5 size-4 shrink-0"
          aria-hidden
        />
        <div className="min-w-0">
          <p className="truncate font-medium">{file.name}</p>
          <p className="text-muted-foreground text-xs">{file.message}</p>
        </div>
      </div>
    );
  }

  const meta = FILE_TYPE_META[file.ext];
  const pct =
    file.stage === "reading" && file.progress
      ? Math.round((file.progress.page / file.progress.totalPages) * 100)
      : null;

  return (
    <div
      className="bg-card flex items-start gap-3 rounded-lg border px-3 py-2.5"
      aria-live="polite"
    >
      <div className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md">
        <Icon icon={meta.icon} className="size-5" aria-hidden />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-sm font-medium">{file.name}</p>
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {meta.label} · {formatBytes(file.size)}
          </span>
        </div>
        {file.stage === "reading" ? (
          <>
            <p className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
              <Icon
                icon="lucide:loader-2"
                className="size-3.5 motion-safe:animate-spin"
                aria-hidden
              />
              {file.progress
                ? `Reading page ${file.progress.page} of ${file.progress.totalPages}…`
                : "Reading file…"}
            </p>
            {pct !== null ? (
              <Progress
                value={pct}
                className="h-1.5"
                aria-label="Reading progress"
              />
            ) : null}
          </>
        ) : (
          <p className="text-success inline-flex items-center gap-1.5 text-xs">
            <Icon icon="lucide:circle-check" className="size-3.5" aria-hidden />
            Read {file.chars.toLocaleString("en-US")} characters
            {file.pages
              ? ` from ${file.pages} ${file.pages === 1 ? "page" : "pages"}`
              : ""}
            . Review the text below.
          </p>
        )}
      </div>
    </div>
  );
}
