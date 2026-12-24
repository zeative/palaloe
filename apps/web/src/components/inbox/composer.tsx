"use client";

import type { TCrmMessageSource } from "@palaloe/contracts";
import { Icon } from "@iconify/react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { SnippetAttachments } from "@/components/snippets/snippet-attachments";
import {
  SnippetPickerPanel,
  useSnippetPicker,
} from "@/components/snippets/snippet-picker";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { TPlatform } from "@/constants/platforms";
import { type TOutgoingMedia, draftReply } from "@/services/inbox";
import type { TSnippetAttachment } from "@/services/snippet/types";
import { uploadFile } from "@/services/upload";
import type { TApiError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { AiSources } from "./ai-sources";
import { BEHAVIOUR } from "./channels";
import {
  FilePreviewImage,
  insertAtSelection,
  restoreSelection,
  wrapSelection,
} from "./composer-tools";
import { EmojiPickerButton } from "./emoji-picker";
import { FormatMenu } from "./format-menu";

const FILE_ICON: Record<string, string> = {
  video: "lucide:video",
  audio: "lucide:music",
};

// A half-written reply survives switching chats, and never follows you into another one.
const drafts = new Map<string, string>();

const TOOL_CLASS = "text-muted-foreground hover:text-foreground size-7";

function Notice({
  icon,
  children,
}: {
  icon: string;
  children: React.ReactNode;
}) {
  return (
    <p
      role="status"
      className="text-muted-foreground flex items-center gap-2 px-1 pb-2 text-xs"
    >
      <Icon icon={icon} className="size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export function Composer({
  conversationId,
  platform,
  placeholder,
  locked,
  aiReplying,
  aiOffReason,
  onAiReplyingChange,
  replyingTo,
  onCancelReply,
  onSend,
  textareaRef,
}: {
  conversationId: string;
  platform: TPlatform;
  placeholder: string;
  /** Why replying is off, or null when it is not. */
  locked: React.ReactNode;
  aiReplying: boolean;
  /** Why the AI cannot answer here by itself. */
  aiOffReason?: string;
  onAiReplyingChange: (on: boolean) => void;
  replyingTo?: { name: string; text: string } | null;
  onCancelReply?: () => void;
  onSend: (text: string, media: TOutgoingMedia[]) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const options = BEHAVIOUR[platform];
  const canReply = !locked;
  const [text, setTextState] = useState(drafts.get(conversationId) ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [attachments, setAttachments] = useState<TSnippetAttachment[]>([]);
  const [drafting, setDrafting] = useState(false);
  /** The AI's last draft, until it is sent, undone or emptied. */
  const [draft, setDraft] = useState<{
    sources: TCrmMessageSource[];
    before: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const setText = (next: string) => {
    setTextState(next);
    if (next) drafts.set(conversationId, next);
    else {
      drafts.delete(conversationId);
      setDraft(null);
    }
  };

  const snippets = useSnippetPicker({
    channel: options.snippets,
    value: text,
    textareaRef,
    onChange: setText,
    // Snippet files are already uploaded; they ride along with the next send.
    onPick: (snippet) =>
      setAttachments((prev) => [...prev, ...snippet.attachments]),
  });

  // Grow with the text, up to the textarea's max height.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text, textareaRef]);

  const busy = uploading || drafting;
  const isEmpty = !text.trim() && !file && attachments.length === 0;

  const upload = async (picked: File): Promise<TOutgoingMedia | null> => {
    setUploading(true);
    try {
      const { url, mediaType } = await uploadFile(picked);
      return {
        mediaUrl: url,
        mediaType,
        mediaFilename: picked.name,
        mediaMimeType: picked.type,
      };
    } catch (error) {
      toast.error((error as TApiError).message);
      return null;
    } finally {
      setUploading(false);
    }
  };

  /** The AI finishes what is typed, or starts from nothing. */
  const writeDraft = async () => {
    const before = text;
    setDrafting(true);
    try {
      const { text: written, sources } = await draftReply(
        conversationId,
        before.trim(),
      );
      setText(written);
      setDraft({ sources, before });
      textareaRef.current?.focus();
    } catch (error) {
      toast.error((error as TApiError).message);
    } finally {
      setDrafting(false);
    }
  };

  const send = async () => {
    if (isEmpty || busy) return;
    const uploaded = file ? await upload(file) : null;
    if (file && !uploaded) return;

    const media: TOutgoingMedia[] = [
      ...(uploaded ? [uploaded] : []),
      ...attachments.map((a) => ({
        mediaUrl: a.url,
        mediaType: a.type,
        mediaFilename: a.name,
        mediaMimeType: a.mimeType ?? "",
      })),
    ];
    onSend(text, media);
    setText("");
    setFile(null);
    setAttachments([]);
    snippets.close();
  };

  return (
    <div className="relative shrink-0 px-3 pt-1 pb-3">
      {locked ? <Notice icon="lucide:lock">{locked}</Notice> : null}

      <div className="border-input bg-card shadow-card focus-within:border-subtle-foreground flex flex-col rounded-xl border transition-colors duration-(--duration-fast)">
        {replyingTo ? (
          <div className="flex items-center gap-2 px-3 pt-2.5 text-xs">
            <div className="border-input text-muted-foreground flex min-w-0 flex-1 gap-1.5 border-l-2 pl-2">
              <span className="shrink-0 font-medium">
                Replying to {replyingTo.name}
              </span>
              <span className="truncate">{replyingTo.text}</span>
            </div>
            <button
              type="button"
              aria-label="Cancel reply"
              onClick={onCancelReply}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/70 grid size-5 shrink-0 place-items-center rounded-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <Icon icon="lucide:x" className="size-3.5" />
            </button>
          </div>
        ) : null}

        {file || attachments.length > 0 ? (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            {file ? (
              <div className="relative flex max-w-60 items-center gap-2.5 rounded-lg border p-1.5 pr-3">
                <span className="bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center overflow-hidden rounded-md">
                  {uploading ? (
                    <Icon
                      icon="lucide:loader-2"
                      className="size-4 animate-spin"
                    />
                  ) : file.type.startsWith("image/") ? (
                    <FilePreviewImage
                      file={file}
                      className="size-full object-cover"
                    />
                  ) : (
                    <Icon
                      icon={
                        FILE_ICON[file.type.split("/")[0]] ?? "lucide:file-text"
                      }
                      className="size-4"
                      aria-hidden
                    />
                  )}
                </span>
                <span className="min-w-0 truncate text-xs font-medium">
                  {file.name}
                </span>
                <button
                  type="button"
                  aria-label="Remove attachment"
                  disabled={uploading}
                  onClick={() => setFile(null)}
                  className="bg-foreground text-background focus-visible:ring-ring/70 absolute -top-1.5 -right-1.5 grid size-4.5 place-items-center rounded-full focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
                >
                  <Icon icon="lucide:x" className="size-3" />
                </button>
              </div>
            ) : null}
            <SnippetAttachments
              size="sm"
              attachments={attachments}
              onRemove={(i) =>
                setAttachments((prev) => prev.filter((_, j) => j !== i))
              }
            />
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          disabled={!canReply}
          readOnly={drafting}
          aria-busy={drafting}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            snippets.sync(
              e.target.value,
              e.target.selectionStart ?? e.target.value.length,
            );
          }}
          onKeyDown={(e) => {
            if (snippets.onKeyDown(e)) return;
            // Enter also commits an IME candidate; only a plain Enter sends.
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void send();
            }
          }}
          className="custom-scrollbar placeholder:text-subtle-foreground max-h-36 min-h-9 w-full resize-none bg-transparent px-3 pt-2.5 pb-1 text-base outline-none disabled:cursor-not-allowed sm:text-sm"
        />

        {draft ? (
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-1.5 text-xs">
            <span className="text-brand-text flex items-center gap-1.5 font-medium">
              <Icon icon="lucide:sparkles" className="size-3.5" aria-hidden />
              {draft.sources.length > 0
                ? "AI draft, based on"
                : "AI draft with no source. Check it before sending."}
            </span>
            {draft.sources.length > 0 ? (
              <AiSources sources={draft.sources} />
            ) : null}
            <button
              type="button"
              onClick={() => {
                setText(draft.before);
                setDraft(null);
              }}
              className="hover:text-foreground focus-visible:ring-ring/70 ml-auto rounded-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              Undo
            </button>
          </div>
        ) : null}

        <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept={options.accept}
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              // Cleared so picking the same file again still fires a change.
              e.target.value = "";
              if (picked) setFile(picked);
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            className={TOOL_CLASS}
            title="Attach a file"
            aria-label="Attach a file"
            disabled={busy || !canReply}
            onClick={() => fileInputRef.current?.click()}
          >
            <Icon icon="lucide:paperclip" />
          </Button>
          <EmojiPickerButton
            className={cn(TOOL_CLASS, "hidden sm:inline-flex")}
            disabled={!canReply}
            returnFocusRef={textareaRef}
            onPick={(emoji) => {
              const next = insertAtSelection(textareaRef.current, text, emoji);
              setText(next.value);
              restoreSelection(textareaRef.current, next.selStart);
            }}
          />
          {options.formatting ? (
            <FormatMenu
              className={cn(TOOL_CLASS, "hidden sm:inline-flex")}
              disabled={!canReply}
              returnFocusRef={textareaRef}
              onFormat={(marker) => {
                const next = wrapSelection(textareaRef.current, text, marker);
                setText(next.value);
                restoreSelection(
                  textareaRef.current,
                  next.selStart,
                  next.selEnd,
                );
              }}
            />
          ) : null}
          <Button
            variant="ghost"
            aria-pressed={snippets.open}
            aria-label="Snippets"
            title="Snippets"
            disabled={!canReply}
            onClick={snippets.toggle}
            className="text-muted-foreground hover:text-foreground aria-pressed:bg-accent h-7 gap-1.5 px-2 text-xs"
          >
            <kbd className="border-input grid h-4 min-w-4 place-items-center rounded-sm border px-1 font-sans text-[10px] leading-none">
              /
            </kbd>
            <span className="hidden sm:inline">Snippets</span>
          </Button>
          <Button
            variant="ghost"
            aria-label="Draft with AI"
            title={
              text.trim()
                ? "The AI finishes your reply. Nothing is sent."
                : "The AI writes a reply for you to edit. Nothing is sent."
            }
            disabled={!canReply || busy}
            onClick={() => void writeDraft()}
            className="text-muted-foreground hover:text-foreground h-7 gap-1.5 px-2 text-xs"
          >
            <Icon
              icon={drafting ? "lucide:loader-2" : "lucide:wand-sparkles"}
              className={cn("size-3.5", drafting && "animate-spin")}
              aria-hidden
            />
            <span className="hidden sm:inline">
              {drafting ? "Writing…" : "Draft with AI"}
            </span>
          </Button>

          <label
            title={
              aiOffReason ??
              (aiReplying
                ? "The AI answers this chat. Turn off to reply yourself."
                : "Turn on to let the AI answer this chat.")
            }
            className={cn(
              "ml-auto flex cursor-pointer items-center gap-2 pr-2 text-xs font-medium",
              aiReplying ? "text-brand-text" : "text-muted-foreground",
            )}
          >
            <Icon icon="lucide:sparkles" className="size-3.5" aria-hidden />
            AI replies
            <Switch
              checked={aiReplying}
              // It can always be turned off, even where it can't be turned on.
              disabled={!!aiOffReason && !aiReplying}
              onCheckedChange={onAiReplyingChange}
              className="data-[state=checked]:bg-brand"
            />
          </label>

          <Button
            size="icon"
            className="size-7 rounded-lg"
            aria-label="Send"
            title="Send (Enter)"
            disabled={isEmpty || busy || !canReply}
            onClick={() => void send()}
          >
            <Icon
              icon={uploading ? "lucide:loader-2" : "lucide:arrow-up"}
              className={cn(uploading && "animate-spin")}
            />
          </Button>
        </div>
      </div>

      <SnippetPickerPanel {...snippets.panelProps} />
    </div>
  );
}
