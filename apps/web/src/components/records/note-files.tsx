"use client";

import { NOTE_FILES_MAX } from "@palaloe/contracts";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { UPLOAD_TYPES } from "@/services/upload";
import { uploadSnippetFile } from "@/services/snippet";
import type { TSnippetAttachment } from "@/services/snippet/types";
import type { TApiError } from "@/utils/api";

/** The files of a note, stored as soon as they are picked, dropped or pasted. */
export function useNoteFiles(initial: TSnippetAttachment[]) {
  const [value, set] = useState(initial);
  const [uploading, setUploading] = useState(0);
  return {
    value,
    set,
    isUploading: uploading > 0,
    remove: (index: number) => set(value.filter((_, i) => i !== index)),
    add: async (list: FileList | null) => {
      const files = [...(list ?? [])].slice(0, NOTE_FILES_MAX - value.length);
      setUploading((count) => count + files.length);
      for (const file of files) {
        try {
          const kept = await uploadSnippetFile(file);
          set((now) => [...now, kept]);
        } catch (error) {
          toast.error((error as TApiError).message);
        }
        setUploading((count) => count - 1);
      }
    },
  };
}

export function NoteFiles({
  files,
}: {
  files: ReturnType<typeof useNoteFiles>;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={UPLOAD_TYPES.join(",")}
        className="hidden"
        onChange={(event) => {
          void files.add(event.target.files);
          event.target.value = "";
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        title={t("Attach a file")}
        aria-label={t("Attach a file")}
        disabled={files.isUploading || files.value.length >= NOTE_FILES_MAX}
        onClick={() => input.current?.click()}
        className="text-muted-foreground"
      >
        <Icon
          icon={
            files.isUploading ? "solar:loader-linear" : "solar:paperclip-linear"
          }
          className={files.isUploading ? "size-4 animate-spin" : "size-4"}
          aria-hidden
        />
      </Button>
    </>
  );
}
