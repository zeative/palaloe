"use client";

import {
  CRM_KNOWLEDGE_FILES_MAX,
  CRM_UPLOAD_MEDIA,
  type TCrmKnowledgeFile,
  type TCrmUploadMediaType,
} from "@palaloe/contracts";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { t } from "@/i18n";
import { UPLOAD_TYPES, uploadFile } from "@/services/upload";
import type { TApiError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { mediaSrc } from "@/utils/media-url";
import { nameFrom } from "@/utils/file-name";

const ICON = {
  image: "solar:gallery-linear",
  video: "solar:videocamera-linear",
  audio: "solar:music-note-linear",
  document: "solar:document-text-linear",
} as const;

const kindOf = ({ mimeType }: TCrmKnowledgeFile) =>
  CRM_UPLOAD_MEDIA[mimeType].type;

/** What it is: the photo itself, or a sign for its kind. */
export function FileThumb({
  file,
  className,
}: {
  file: TCrmKnowledgeFile;
  className?: string;
}) {
  const kind = kindOf(file);
  return (
    <a
      href={mediaSrc(file.url) ?? undefined}
      target="_blank"
      rel="noreferrer"
      title={file.name || file.filename}
      className={cn(
        "bg-muted text-muted-foreground focus-visible:ring-ring/50 grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:outline-none",
        className,
      )}
    >
      {kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={mediaSrc(file.url) ?? undefined}
          alt={file.name}
          className="size-full object-cover"
        />
      ) : (
        <Icon icon={ICON[kind]} className="size-4.5" aria-hidden />
      )}
    </a>
  );
}

/** The files of one entry: stored as they are picked, saved with its words. */
export function useKnowledgeFiles(saved: TCrmKnowledgeFile[]) {
  const [value, set] = useState(saved);
  const [uploading, setUploading] = useState(0);
  const add = async (picked: Iterable<File> | null) => {
    const room = CRM_KNOWLEDGE_FILES_MAX - value.length - uploading;
    const files = [...(picked ?? [])];
    if (files.length > room)
      toast.error(
        t("At most {max} files", {
          max: CRM_KNOWLEDGE_FILES_MAX,
        }),
      );
    const taken = files.slice(0, Math.max(0, room));
    setUploading((count) => count + taken.length);
    const kept = await Promise.all(
      taken.map(async (file): Promise<TCrmKnowledgeFile[]> => {
        try {
          const { url } = await uploadFile(file);
          return [
            {
              url,
              name: nameFrom(file.name),
              filename: file.name.slice(-255),
              mimeType: file.type as TCrmUploadMediaType,
            },
          ];
        } catch (error) {
          toast.error((error as TApiError).message);
          return [];
        }
      }),
    );
    // In the order they were picked, whichever was up first.
    set((now) => [...now, ...kept.flat()]);
    setUploading((count) => count - taken.length);
  };
  return {
    value,
    add,
    set,
    isUploading: uploading > 0,
    isDirty: JSON.stringify(value) !== JSON.stringify(saved),
    /** The AI picks them by what they are called. */
    isNameless: value.some(({ name }) => !name.trim()),
  };
}

export function KnowledgeFiles({
  files,
  disabled,
}: {
  files: ReturnType<typeof useKnowledgeFiles>;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const { value, set, add, isUploading } = files;
  const isFull = value.length >= CRM_KNOWLEDGE_FILES_MAX;
  return (
    <div className="flex flex-col gap-2">
      {value.map((file, i) => (
        <div key={file.url} className="flex items-center gap-2">
          <FileThumb file={file} />
          <Input
            value={file.name}
            maxLength={120}
            disabled={disabled}
            onChange={(event) =>
              set(
                value.map((one, at) =>
                  at === i ? { ...one, name: event.target.value } : one,
                ),
              )
            }
            // Enter would send the form it stands in.
            onKeyDown={(event) =>
              event.key === "Enter" && event.preventDefault()
            }
            placeholder={t("What is it?")}
            aria-label={t("What {name} is", { name: file.filename })}
            aria-invalid={!file.name.trim()}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => set(value.filter((_, at) => at !== i))}
            aria-label={t("Remove {name}", {
              name: file.name || file.filename,
            })}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 touch:size-10 grid size-8 shrink-0 place-items-center rounded-lg focus-visible:ring-2 focus-visible:outline-none"
          >
            <Icon icon="solar:close-linear" className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      {isFull ? null : (
        <button
          type="button"
          disabled={disabled || isUploading}
          onClick={() => input.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void add(event.dataTransfer.files);
          }}
          className={cn(
            "border-input text-muted-foreground hover:border-subtle-foreground/60 hover:text-foreground focus-visible:ring-ring/50 touch:h-11 flex h-9 items-center justify-center gap-2 rounded-lg border border-dashed text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none",
            dragging && "border-foreground text-foreground",
          )}
        >
          {isUploading ? (
            <Spinner className="size-4" />
          ) : (
            <Icon
              icon="solar:paperclip-linear"
              className="size-4"
              aria-hidden
            />
          )}
          {t("Photo or file")}
        </button>
      )}
      <input
        ref={input}
        type="file"
        multiple
        accept={UPLOAD_TYPES.join(",")}
        className="hidden"
        onChange={(event) => {
          void add(event.target.files);
          event.target.value = "";
        }}
      />
    </div>
  );
}
