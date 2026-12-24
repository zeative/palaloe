"use client";

import { Icon } from "@iconify/react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { SnippetAttachments } from "@/components/snippets/snippet-attachments";
import { Button } from "@/components/ui/button";
import { uploadSnippetFile } from "@/services/snippet";
import type { TSnippetAttachment } from "@/services/snippet/types";

const MAX_FILES = 10;
const MAX_BYTES = 50 * 1024 * 1024;
const ACCEPT = "image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.zip";

// Files upload as soon as they're picked, so saving the snippet only sends URLs.
export function AttachmentField({
  value,
  onChange,
  onUploadingChange,
  disabled,
}: {
  value: TSnippetAttachment[];
  onChange: (next: TSnippetAttachment[]) => void;
  onUploadingChange: (uploading: boolean) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);

  const handleFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const room = MAX_FILES - value.length;
    const files = Array.from(list).slice(0, room);
    if (list.length > room)
      toast.error(`A snippet can hold up to ${MAX_FILES} files.`);
    const ok = files.filter((f) => {
      if (f.size <= MAX_BYTES) return true;
      toast.error(`${f.name} is over 50 MB.`);
      return false;
    });
    if (ok.length === 0) return;

    setUploading(ok.length);
    onUploadingChange(true);
    const results = await Promise.allSettled(ok.map(uploadSnippetFile));
    const added: TSnippetAttachment[] = [];
    results.forEach((r, i) => {
      if (r.status === "fulfilled" && r.value.url) added.push(r.value);
      else toast.error(`Couldn't upload ${ok[i].name}.`);
    });
    onChange([...value, ...added]);
    setUploading(0);
    onUploadingChange(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <SnippetAttachments
        attachments={value}
        onRemove={
          disabled
            ? undefined
            : (i) => onChange(value.filter((_, j) => j !== i))
        }
        className="pt-2"
      />
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || uploading > 0 || value.length >= MAX_FILES}
        >
          <Icon
            icon={uploading ? "lucide:loader-2" : "lucide:paperclip"}
            className={uploading ? "size-4 animate-spin" : "size-4"}
            aria-hidden
          />
          {uploading ? `Uploading ${uploading}…` : "Add photos or documents"}
        </Button>
        <span className="text-muted-foreground text-xs tabular-nums">
          {value.length}/{MAX_FILES} files · max 50 MB each
        </span>
      </div>
    </div>
  );
}
