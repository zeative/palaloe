"use client";

import {
  type TCrmMessageSource,
  type TDiscordMention,
  type TNative,
  type TNativeType,
  encodeMentions,
  nextSlot,
  textMaxOf,
} from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { SnippetAttachments } from "@/components/snippets/snippet-attachments";
import {
  SnippetPickerPanel,
  useSnippetPicker,
} from "@/components/snippets/snippet-picker";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import type { TPlatform } from "@/constants/platforms";
import { t } from "@/i18n";
import { type TOutgoingMedia, draftReply } from "@/services/inbox";
import type { TSnippetAttachment } from "@/services/snippet/types";
import { uploadFile } from "@/services/upload";
import type { TApiError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { AiSources } from "./ai-sources";
import { BEHAVIOUR } from "./channels";
import {
  ServerEmojis,
  type TTagPlace,
  stillIn,
  useTagging,
} from "./discord/tagging";
import { EnvelopeFields, type TEnvelope, badAddress, changedIn } from "./email";
import {
  FilePreviewImage,
  insertAtSelection,
  restoreSelection,
  wrapSelection,
} from "./composer-tools";
import { EmojiPickerButton } from "./emoji-picker";
import { FormatMenu } from "./format-menu";
import { NATIVE, SendNative } from "./send-native";
import { VoiceRecorder, canRecord } from "./voice-recorder";

const FILE_ICON: Record<string, string> = {
  video: "solar:videocamera-linear",
  audio: "solar:music-note-linear",
};

// A half-written reply survives switching chats, and never follows you into another one.
const drafts = new Map<string, string>();
const draftMentions = new Map<string, TDiscordMention[]>();

const TOOL_CLASS =
  "text-muted-foreground hover:text-foreground size-8 rounded-lg [&_svg]:size-[1.125rem]";

function Notice({
  icon,
  children,
}: {
  icon: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className="text-muted-foreground bg-muted mb-2 flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs"
    >
      <Icon icon={icon} className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}

/** Whether the AI answers this chat by itself. */
function AiSwitch({
  aiReplying,
  aiOffReason,
  onAiReplyingChange,
}: {
  aiReplying: boolean;
  aiOffReason?: string;
  onAiReplyingChange: (on: boolean) => void;
}) {
  return (
    <label
      title={
        aiOffReason ??
        (aiReplying
          ? t("The AI answers this chat. Turn off to reply yourself.")
          : t("Turn on to let the AI answer this chat."))
      }
      className={cn(
        "flex cursor-pointer items-center gap-2 text-xs font-medium",
        aiReplying ? "text-brand-text" : "text-muted-foreground",
      )}
    >
      <Icon icon="solar:sparkles-linear" className="size-3.5" aria-hidden />
      {t("AI replies")}
      <Switch
        checked={aiReplying}
        // It can always be turned off, even where it can't be turned on.
        disabled={!!aiOffReason && !aiReplying}
        onCheckedChange={onAiReplyingChange}
        className="data-[state=checked]:bg-brand"
      />
    </label>
  );
}

/** On a phone: everything there is besides writing, behind one plus. */
function PlusMenu({
  disabled,
  natives,
  onFile,
  onNative,
  onSnippets,
  onDraft,
}: {
  disabled: boolean;
  natives: TNativeType[];
  onFile: (accept?: string) => void;
  onNative: (type: TNativeType) => void;
  onSnippets: () => void;
  onDraft: () => void;
}) {
  const item = (icon: string, label: string, onSelect: () => void) => (
    <DropdownMenuItem key={label} onSelect={onSelect}>
      <Icon icon={icon} className="size-5" aria-hidden />
      {label}
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("Add")}
          disabled={disabled}
          className="order-1 col-span-1! m-1 rounded-full md:hidden"
        >
          <Icon icon="solar:add-linear" className="size-6" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {item("solar:gallery-minimalistic-linear", t("Photo or video"), () =>
          onFile("image/*,video/mp4"),
        )}
        {item("solar:document-text-linear", t("Document"), () => onFile())}
        {natives.map((type) =>
          item(NATIVE()[type].icon, NATIVE()[type].label, () => onNative(type)),
        )}
        <DropdownMenuSeparator />
        {item("solar:bolt-linear", t("Snippets"), onSnippets)}
        {item("solar:magic-wand-3-linear", t("Draft with AI"), onDraft)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Composer({
  conversationId,
  platform,
  placeholder,
  locked,
  aiReplying,
  hasAi,
  aiOffReason,
  onAiReplyingChange,
  replyingTo,
  onCancelReply,
  natives,
  handle,
  envelope,
  tags = null,
  onSend,
  onTyping,
  fill,
  textareaRef,
}: {
  conversationId: string;
  platform: TPlatform;
  placeholder: string;
  /** Why replying is off, or null when it is not. */
  locked: React.ReactNode;
  aiReplying: boolean;
  /** Where the AI never answers, there is no switch for it. */
  hasAi: boolean;
  /** Why the AI cannot answer here by itself. */
  aiOffReason?: string;
  onAiReplyingChange: (on: boolean) => void;
  replyingTo?: { name: string; text: string } | null;
  onCancelReply?: () => void;
  /** What the channel has of its own to send: contacts, places… */
  natives: TNativeType[];
  /** Takes the chat or ends it: over the box on a phone, in the bar elsewhere. */
  handle: React.ReactNode;
  /** For an email: what the answer goes out with, unless it is changed here. */
  envelope?: TEnvelope;
  /** On Discord: where people, roles and channels can be tagged from. */
  tags?: TTagPlace | null;
  onSend: (
    text: string,
    media: TOutgoingMedia[],
    native?: TNative,
    email?: { subject?: string; cc?: string[] },
    mentions?: TDiscordMention[],
  ) => void;
  /** While something is being typed. */
  onTyping?: () => void;
  /** Puts what is known of this chat in a snippet. */
  fill: (text: string) => Promise<string>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const options = BEHAVIOUR[platform];
  const canReply = !locked;
  const [text, setTextState] = useState(drafts.get(conversationId) ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [attachments, setAttachments] = useState<TSnippetAttachment[]>([]);
  const [drafting, setDrafting] = useState(false);
  const [adding, setAdding] = useState<TNativeType | null>(null);
  const [recording, setRecording] = useState(false);
  /** The AI's last draft, until it is sent, undone or emptied. */
  const [draft, setDraft] = useState<{
    sources: TCrmMessageSource[];
    before: string;
  } | null>(null);
  /** Typed over the envelope; null while it is as it came. */
  const [ownEnvelope, setOwnEnvelope] = useState<TEnvelope | null>(null);
  const written = ownEnvelope ?? envelope;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const setText = (next: string) => {
    setTextState(next);
    if (next) drafts.set(conversationId, next);
    else {
      drafts.delete(conversationId);
      setDraft(null);
    }
  };
  const [mentions, setMentionsState] = useState(
    draftMentions.get(conversationId) ?? [],
  );
  const setMentions = (next: TDiscordMention[]) => {
    setMentionsState(next);
    draftMentions.set(conversationId, next);
  };
  const tagging = useTagging({
    place: tags,
    value: text,
    mentions,
    textareaRef,
    onChange: (next, those) => {
      setText(next);
      setMentions(those);
    },
  });

  const snippets = useSnippetPicker({
    channel: options.snippets,
    value: text,
    textareaRef,
    onChange: setText,
    // Snippet files are already uploaded; they ride along with the next send.
    onPick: (snippet) =>
      setAttachments((prev) => [...prev, ...snippet.attachments]),
    fill,
  });
  /** To what is still to be filled in, from there on or from the start. */
  const goToSlot = (from = 0) => {
    const slot = nextSlot(text, from) ?? nextSlot(text);
    const el = textareaRef.current;
    if (!slot || !el) return false;
    el.focus();
    el.setSelectionRange(slot.start, slot.end);
    return true;
  };
  /** Sent the way it is when asked twice: braces can be meant. */
  const asked = useRef("");

  // Grow with the text, up to the textarea's max height.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text, textareaRef]);

  const busy = uploading || drafting;
  const isEmpty = !text.trim() && !file && attachments.length === 0;
  /** So many characters more than one message takes there. */
  const tooMany = encodeMentions(text, mentions).length - textMaxOf(platform);
  const isAddressed =
    !written || (written.subject.trim() !== "" && !badAddress(written.cc));

  const pickFile = (accept: string = options.accept) => {
    const input = fileInputRef.current;
    if (!input) return;
    input.accept = accept;
    input.click();
  };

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
    if (isEmpty || busy || !isAddressed || tooMany > 0) return;
    if (asked.current !== text && goToSlot()) {
      asked.current = text;
      toast(t("Something is still to be filled in"));
      return;
    }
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
    onSend(
      text,
      media,
      undefined,
      written && envelope ? changedIn(written, envelope) : undefined,
      stillIn(text, mentions),
    );
    setOwnEnvelope(null);
    setText("");
    setMentions([]);
    setFile(null);
    setAttachments([]);
    snippets.close();
  };

  return (
    <div className="group/composer relative mx-auto w-full max-w-[47rem] shrink-0 px-3 pb-3 max-md:px-2 max-md:pb-[max(0.5rem,var(--safe-bottom))] sm:px-4 sm:pb-4">
      {locked ? (
        <Notice icon="solar:lock-keyhole-minimalistic-linear">{locked}</Notice>
      ) : null}

      {/* On a phone who answers lies over the box, out of the way of typing. */}
      <div className="flex h-10 items-center justify-between gap-3 pb-1.5 pl-1.5 group-has-[textarea:focus]/composer:hidden md:hidden">
        {hasAi || aiReplying ? (
          <AiSwitch {...{ aiReplying, aiOffReason, onAiReplyingChange }} />
        ) : (
          <span />
        )}
        {aiReplying ? null : handle}
      </div>

      {/* A phone has one line: the plus, what is written, and send. */}
      <div className="bg-card shadow-float focus-within:shadow-float-on flex flex-col rounded-2xl transition-shadow duration-(--duration-fast) max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)_auto] max-md:items-end max-md:rounded-[1.625rem] max-md:*:col-span-full">
        {replyingTo ? (
          <div className="flex items-center gap-2 px-3 pt-2.5 text-xs">
            <div className="border-input text-muted-foreground flex min-w-0 flex-1 gap-1.5 border-l-2 pl-2">
              <span className="shrink-0 font-medium">
                {t("Replying to {name}", { name: replyingTo.name })}
              </span>
              <span className="truncate">{replyingTo.text}</span>
            </div>
            <button
              type="button"
              aria-label={t("Cancel reply")}
              onClick={onCancelReply}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 grid size-5 shrink-0 place-items-center rounded-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <Icon icon="solar:close-linear" className="size-3.5" />
            </button>
          </div>
        ) : null}

        {written ? (
          <EnvelopeFields
            value={written}
            onChange={setOwnEnvelope}
            disabled={!canReply}
          />
        ) : null}

        {file || attachments.length > 0 ? (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            {file ? (
              <div className="relative flex max-w-60 items-center gap-2.5 rounded-lg border p-1.5 pr-3">
                <span className="bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center overflow-hidden rounded-md">
                  {uploading ? (
                    <Icon
                      icon="solar:loader-linear"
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
                        FILE_ICON[file.type.split("/")[0]] ??
                        "solar:document-text-linear"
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
                  aria-label={t("Remove attachment")}
                  disabled={uploading}
                  onClick={() => setFile(null)}
                  className="bg-foreground text-background focus-visible:ring-ring/50 absolute -top-1.5 -right-1.5 grid size-4.5 place-items-center rounded-full focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
                >
                  <Icon icon="solar:close-linear" className="size-3" />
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

        {recording ? (
          <VoiceRecorder
            onCancel={() => setRecording(false)}
            onDone={async ({ file: recorded, isVoice }) => {
              const media = await upload(recorded);
              if (media) onSend("", [{ ...media, isVoice }]);
            }}
          />
        ) : null}
        <textarea
          hidden={recording}
          ref={textareaRef}
          rows={written ? 3 : 1}
          value={text}
          disabled={!canReply}
          readOnly={drafting}
          aria-busy={drafting}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value) onTyping?.();
            const caret = e.target.selectionStart ?? e.target.value.length;
            snippets.sync(e.target.value, caret);
            tagging.sync(e.target.value, caret);
          }}
          onBlur={tagging.close}
          onKeyDown={(e) => {
            if (snippets.onKeyDown(e) || tagging.onKeyDown(e)) return;
            if (
              e.key === "Tab" &&
              !e.shiftKey &&
              goToSlot(e.currentTarget.selectionEnd)
            ) {
              e.preventDefault();
              return;
            }
            // Enter also commits an IME candidate; only a plain Enter sends. In
            // an email it starts a new line, and takes Ctrl to send.
            const sends = written ? e.ctrlKey || e.metaKey : !e.shiftKey;
            if (e.key === "Enter" && sends && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          className={cn(
            "custom-scrollbar placeholder:text-subtle-foreground touch:text-base min-h-11 w-full resize-none bg-transparent px-4 pt-3 pb-1.5 text-base leading-[1.45] outline-none disabled:cursor-not-allowed max-md:order-2 max-md:col-span-1! max-md:min-h-13 max-md:px-0 max-md:py-3.5 md:text-[0.875rem]",
            written ? "max-h-[min(40svh,22rem)]" : "max-h-44",
          )}
        />

        {draft ? (
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-1.5 text-xs">
            <span className="text-brand-text flex items-center gap-1.5 font-medium">
              <Icon
                icon="solar:sparkles-linear"
                className="size-3.5"
                aria-hidden
              />
              {draft.sources.length > 0
                ? t("AI draft, based on")
                : t("AI draft with no source. Check it before sending.")}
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
              className="hover:text-foreground focus-visible:ring-ring/50 ml-auto rounded-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              {t("Undo")}
            </button>
          </div>
        ) : null}

        <div
          className={cn(
            "flex items-center gap-0.5 px-2 pb-2 max-md:contents",
            recording && "hidden!",
          )}
        >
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
          <PlusMenu
            disabled={busy || !canReply}
            natives={natives}
            onFile={pickFile}
            onNative={setAdding}
            onSnippets={snippets.toggle}
            onDraft={() => void writeDraft()}
          />
          {natives.length === 0 ? (
            <Button
              variant="ghost"
              size="icon"
              className={cn(TOOL_CLASS, "max-md:hidden")}
              title={t("Attach a file")}
              aria-label={t("Attach a file")}
              disabled={busy || !canReply}
              onClick={() => pickFile()}
            >
              <Icon icon="solar:paperclip-linear" />
            </Button>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn(TOOL_CLASS, "max-md:hidden")}
                  title={t("Add")}
                  aria-label={t("Add a file, contact or place")}
                  disabled={busy || !canReply}
                >
                  <Icon icon="solar:add-circle-linear" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top" className="w-48">
                <DropdownMenuItem
                  onSelect={() => pickFile("image/*,video/mp4")}
                >
                  <Icon
                    icon="solar:gallery-minimalistic-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Photo or video")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => pickFile()}>
                  <Icon
                    icon="solar:document-text-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Document")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {natives.map((type) => (
                  <DropdownMenuItem key={type} onSelect={() => setAdding(type)}>
                    <Icon
                      icon={NATIVE()[type].icon}
                      className="size-4"
                      aria-hidden
                    />
                    {NATIVE()[type].label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <EmojiPickerButton
            className={cn(TOOL_CLASS, "max-md:hidden")}
            disabled={!canReply}
            returnFocusRef={textareaRef}
            onPick={(emoji) => {
              const next = insertAtSelection(textareaRef.current, text, emoji);
              setText(next.value);
              restoreSelection(textareaRef.current, next.selStart);
            }}
            own={
              tags
                ? (close) => (
                    <ServerEmojis
                      server={tags.server}
                      onPick={(one) => {
                        const next = insertAtSelection(
                          textareaRef.current,
                          text,
                          `${one.text} `,
                        );
                        setText(next.value);
                        setMentions([
                          ...mentions.filter(({ id }) => id !== one.id),
                          one,
                        ]);
                        restoreSelection(textareaRef.current, next.selStart);
                        close();
                      }}
                    />
                  )
                : undefined
            }
          />
          {options.formatting ? (
            <FormatMenu
              markup={options.markup}
              className={cn(TOOL_CLASS, "max-md:hidden")}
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
            aria-label={t("Snippets")}
            title={t("Snippets")}
            disabled={!canReply}
            onClick={snippets.toggle}
            className="text-muted-foreground hover:text-foreground aria-pressed:bg-accent h-8 gap-1.5 rounded-lg px-2 text-xs max-md:hidden"
          >
            <kbd className="border-input grid h-4 min-w-4 place-items-center rounded-sm border px-1 font-sans text-[10px] leading-none">
              /
            </kbd>
            {t("Snippets")}
          </Button>
          <Button
            variant="ghost"
            aria-label={t("Draft with AI")}
            title={
              text.trim()
                ? t("The AI finishes your reply. Nothing is sent.")
                : t("The AI writes a reply for you to edit. Nothing is sent.")
            }
            disabled={!canReply || busy}
            onClick={() => void writeDraft()}
            className="text-muted-foreground hover:text-foreground h-8 gap-1.5 rounded-lg px-2 text-xs max-md:hidden"
          >
            <Icon
              icon={
                drafting ? "solar:loader-linear" : "solar:magic-wand-3-linear"
              }
              className={cn("size-3.5", drafting && "animate-spin")}
              aria-hidden
            />
            {drafting ? t("Writing…") : t("Draft with AI")}
          </Button>

          {tooMany > 0 ? (
            <span
              role="status"
              className="text-destructive px-2 text-xs tabular-nums max-md:order-4 max-md:col-span-full max-md:justify-self-end max-md:pr-4 max-md:pb-2"
            >
              {t("{n} too many", { n: tooMany })}
            </span>
          ) : null}

          {aiReplying || hasAi ? (
            <span className="ml-auto pr-2.5 max-md:hidden">
              <AiSwitch {...{ aiReplying, aiOffReason, onAiReplyingChange }} />
            </span>
          ) : null}

          {isEmpty && natives.length > 0 && canRecord() ? (
            <Button
              variant="outline"
              size="icon"
              className={cn(
                "size-8 rounded-full max-md:order-3 max-md:col-span-1! max-md:m-1",
                !(aiReplying || hasAi) && "ml-auto",
              )}
              aria-label={t("Record a voice message")}
              title={t("Voice message")}
              disabled={busy || !canReply}
              onClick={() => setRecording(true)}
            >
              <Icon icon="solar:microphone-3-linear" />
            </Button>
          ) : (
            <Button
              size="icon"
              className={cn(
                "size-8 rounded-full max-md:order-3 max-md:col-span-1! max-md:m-1",
                !(aiReplying || hasAi) && "ml-auto",
              )}
              aria-label={t("Send")}
              title={written ? t("Send (Ctrl+Enter)") : t("Send (Enter)")}
              disabled={
                isEmpty || busy || !canReply || !isAddressed || tooMany > 0
              }
              onClick={() => void send()}
            >
              <Icon
                icon={
                  uploading ? "solar:loader-linear" : "solar:arrow-up-linear"
                }
                className={cn(uploading && "animate-spin")}
              />
            </Button>
          )}
        </div>
      </div>

      {tagging.list}
      <SnippetPickerPanel {...snippets.panelProps} />
      <SendNative
        type={adding}
        text={text}
        onClose={() => setAdding(null)}
        onSend={(native, words) => {
          onSend(words, [], native);
          if (words) setText("");
        }}
      />
    </div>
  );
}
