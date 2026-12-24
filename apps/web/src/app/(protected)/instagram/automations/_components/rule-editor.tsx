"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { BackLink } from "@/components/analytics/back-link";
import { SectionCard } from "@/components/analytics/section-card";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { cn } from "@/utils/classname";
import { useCreateRule, useGetIgProfile, useUpdateRule } from "../_api";
import {
  proxiedImageUrl,
  renderTemplatePreview,
  renderTextPreview,
} from "../_lib/ig-preview";
import { PostPicker } from "./post-picker";
import { RulePreview } from "./rule-preview";
import { CommentAutomationNotice } from "./rules-list";
import {
  type ActionType,
  type AutomationRule,
  type IgChannel,
  type RuleTemplate,
  type TriggerType,
  TRIGGERS,
  createdIdOf,
  describeRule,
  errorMessage,
  extractPostId,
} from "./rules-shared";

// Stand-in commenter/DM sender for the preview — a real IG account so the avatar and
// verified badge look genuine, independent of whichever account is actually connected.
const PREVIEW_VIEWER = "zaadevofc";

const MODERATION: ActionType[] = ["HIDE_COMMENT", "DELETE_COMMENT"];

type FormState = {
  trigger: TriggerType;
  keyword: string;
  postScope: "all" | "one";
  postId: string;
  actionType: ActionType;
  text: string;
  templateId: string;
  tag: string;
  publicReplyText: string;
};

type FieldKey = "keyword" | "postId" | "text" | "templateId" | "tag";
const FIELD_ORDER: FieldKey[] = [
  "keyword",
  "postId",
  "text",
  "templateId",
  "tag",
];
// Where focus lands for each invalid field.
const FIELD_ID: Record<FieldKey, string> = {
  keyword: "keyword",
  postId: "postLink",
  text: "replyText",
  templateId: "templateId",
  tag: "tag",
};

function toForm(rule: AutomationRule | null): FormState {
  const a = rule?.actions?.[0];
  return {
    trigger: rule?.trigger ?? "KEYWORD",
    keyword: rule?.keyword ?? "",
    postScope: rule?.postId ? "one" : "all",
    postId: rule?.postId ?? "",
    actionType: a?.type ?? "SEND_TEXT",
    text: a?.text ?? "",
    templateId: a?.templateId ?? "",
    tag: a?.tag ?? "",
    publicReplyText: rule?.conditions?.publicReplyText ?? "",
  };
}

function Field({
  id,
  label,
  required,
  optional,
  hint,
  error,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
        {optional ? (
          <span className="text-muted-foreground font-normal"> (optional)</span>
        ) : null}
      </Label>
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

// A radio rendered as a selectable card; the dot and the border both carry the selected state.
function ChoiceCard({
  value,
  id,
  icon,
  title,
  hint,
  checked,
}: {
  value: string;
  id: string;
  icon?: string;
  title: string;
  hint: string;
  checked: boolean;
}) {
  return (
    <Label
      htmlFor={id}
      className={cn(
        "hover:bg-muted/50 flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal transition-colors",
        checked && "border-primary bg-primary/5 hover:bg-primary/5",
      )}
    >
      <RadioGroupItem value={value} id={id} className="mt-0.5" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium">
          {icon ? (
            <Icon
              icon={icon}
              className="text-muted-foreground size-4 shrink-0"
              aria-hidden
            />
          ) : null}
          {title}
        </span>
        <span className="text-muted-foreground text-xs">{hint}</span>
      </span>
    </Label>
  );
}

export function RuleEditor({
  channel,
  templates,
  templatesLoading,
  templatesError,
  retryTemplates,
  editing,
  backHref,
  onLeave,
  onSaved,
}: {
  channel: IgChannel;
  templates: RuleTemplate[];
  templatesLoading: boolean;
  templatesError: boolean;
  retryTemplates: () => void;
  editing: AutomationRule | null;
  backHref: string;
  onLeave: () => void;
  onSaved: (ruleId?: string) => void;
}) {
  const queryClient = useQueryClient();
  const createRule = useCreateRule();
  const updateRule = useUpdateRule();
  const saved = useRef(false);

  const [initial] = useState(() => toForm(editing));
  const [form, setForm] = useState<FormState>(initial);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>(
    {},
  );
  const [submitted, setSubmitted] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const isPending = createRule.isPending || updateRule.isPending;
  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initial),
    [form, initial],
  );
  const isComment = form.trigger === "COMMENT";
  const igUsername = channel.instagramUsername || undefined;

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

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  // Moderation only acts on a comment node, so leaving COMMENT drops it back to a text reply.
  const setTrigger = (trigger: TriggerType) =>
    setForm((f) => ({
      ...f,
      trigger,
      actionType:
        trigger !== "COMMENT" && MODERATION.includes(f.actionType)
          ? "SEND_TEXT"
          : f.actionType,
    }));

  const selectedTemplate = templates.find((t) => t.id === form.templateId);
  // An edited rule may point at a template that has since been deleted.
  const templateMissing =
    !!form.templateId &&
    !templatesLoading &&
    !templatesError &&
    !selectedTemplate;

  const errors: Partial<Record<FieldKey, string>> = {
    keyword:
      form.trigger === "KEYWORD" && !form.keyword.trim()
        ? "Enter the word this automation watches for."
        : undefined,
    postId:
      isComment && form.postScope === "one" && !form.postId.trim()
        ? "Pick a post, or paste its link. Or switch to all posts."
        : undefined,
    text:
      form.actionType === "SEND_TEXT" && !form.text.trim()
        ? "Write the message to send."
        : undefined,
    templateId:
      form.actionType !== "SEND_SNIPPET"
        ? undefined
        : !form.templateId
          ? "Choose a template to send."
          : templateMissing
            ? "The saved template no longer exists. Choose another."
            : undefined,
    tag:
      form.actionType === "ADD_TAG" && !form.tag.trim()
        ? "Enter a tag name."
        : undefined,
  };
  const errorCount = Object.values(errors).filter(Boolean).length;
  const errorFor = (key: FieldKey) =>
    submitted || touched[key] ? errors[key] : undefined;
  const touch = (key: FieldKey) =>
    setTouched((t) => (t[key] ? t : { ...t, [key]: true }));

  // The commenter/DM sender shown in the preview — a stand-in real account, not the connected one.
  const { data: viewerProfile } = useGetIgProfile(PREVIEW_VIEWER);
  const { data: accountProfile } = useGetIgProfile(igUsername);
  // keepPreviousData can hold another username's profile, so only trust an exact match.
  const account =
    accountProfile?.username === igUsername ? accountProfile : undefined;
  const viewer =
    viewerProfile?.username === PREVIEW_VIEWER ? viewerProfile : undefined;

  // What the API will actually deliver, run through the same transform as the backend.
  const dmPreview = useMemo(() => {
    if (form.actionType === "SEND_TEXT") return renderTextPreview(form.text);
    if (form.actionType === "SEND_SNIPPET")
      return selectedTemplate ? renderTemplatePreview(selectedTemplate) : null;
    return null;
  }, [form.actionType, form.text, selectedTemplate]);

  const leave = () => {
    if (isDirty && !isPending) setConfirmLeave(true);
    else onLeave();
  };

  const submit = () => {
    setSubmitted(true);
    const firstInvalid = FIELD_ORDER.find((k) => errors[k]);
    if (firstInvalid) {
      document.getElementById(FIELD_ID[firstInvalid])?.focus();
      toast.error(
        errorCount === 1
          ? "One field needs attention."
          : `${errorCount} fields need attention.`,
      );
      return;
    }

    const action =
      form.actionType === "SEND_TEXT"
        ? { type: "SEND_TEXT", text: form.text }
        : form.actionType === "SEND_SNIPPET"
          ? { type: "SEND_SNIPPET", templateId: form.templateId }
          : form.actionType === "ADD_TAG"
            ? { type: "ADD_TAG", tag: form.tag }
            : { type: form.actionType };

    const keyword = form.keyword.trim();
    const payload = {
      channelId: channel.id,
      platform: "INSTAGRAM",
      trigger: form.trigger,
      keyword:
        form.trigger === "KEYWORD" || (isComment && keyword) ? keyword : null,
      postId:
        isComment && form.postScope === "one" && form.postId.trim()
          ? extractPostId(form.postId)
          : null,
      // Send null (not undefined) so clearing the field actually erases it on update.
      conditions:
        isComment && form.publicReplyText.trim()
          ? { publicReplyText: form.publicReplyText.trim() }
          : null,
      actions: [action],
    };

    const name = describeRule({
      trigger: form.trigger,
      keyword: payload.keyword,
    });
    const done = (id?: string) => {
      saved.current = true;
      toast.success(editing ? `${name} saved` : `${name} created`);
      queryClient.invalidateQueries({ queryKey: ["automation-rules"] });
      onSaved(id);
    };
    const onError = (e: unknown) =>
      toast.error(
        editing
          ? "Couldn't save your changes."
          : "Couldn't create the automation.",
        {
          description: errorMessage(e),
        },
      );

    if (editing) {
      updateRule.mutate(
        { id: editing.id, ...payload },
        { onSuccess: () => done(editing.id), onError },
      );
    } else {
      createRule.mutate(payload, {
        onSuccess: (res) => done(createdIdOf(res)),
        onError,
      });
    }
  };

  const handle = igUsername ? `@${igUsername}` : channel.name;

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        breadcrumbs={
          // Client-side navigation skips beforeunload, so the back link asks here instead.
          <span
            onClickCapture={(e) => {
              if (isDirty && !isPending) {
                e.preventDefault();
                setConfirmLeave(true);
              }
            }}
          >
            <BackLink href={backHref} label="Automations" />
          </span>
        }
        title={editing ? "Edit automation" : "New automation"}
        description={`Runs on ${handle}. Rules reply before the AI does, and only the most specific match runs.`}
        className="pb-0"
      />

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]"
      >
        <div className="flex min-w-0 flex-col gap-6">
          {isComment && channel.commentAutomationEnabled === false ? (
            <CommentAutomationNotice channel={channel} />
          ) : null}

          <SectionCard
            title="Trigger"
            description="What starts this automation"
          >
            <div className="flex flex-col gap-5">
              <RadioGroup
                value={form.trigger}
                onValueChange={(v) => setTrigger(v as TriggerType)}
                className="grid-cols-1 sm:grid-cols-2"
                aria-label="Trigger"
              >
                {TRIGGERS.map((t) => (
                  <ChoiceCard
                    key={t.value}
                    value={t.value}
                    id={`trigger-${t.value}`}
                    icon={t.icon}
                    title={t.option}
                    hint={t.hint}
                    checked={form.trigger === t.value}
                  />
                ))}
              </RadioGroup>

              {form.trigger === "KEYWORD" || isComment ? (
                <Field
                  id="keyword"
                  label="Keyword"
                  required={form.trigger === "KEYWORD"}
                  optional={isComment}
                  error={errorFor("keyword")}
                  hint={
                    isComment
                      ? "Matches any comment containing this word. Leave empty to reply to every comment."
                      : "Matches any message containing this word. Not case-sensitive."
                  }
                >
                  <Input
                    id="keyword"
                    value={form.keyword}
                    onChange={(e) => set("keyword", e.target.value)}
                    onBlur={() => touch("keyword")}
                    placeholder={isComment ? "MAU" : "INFO"}
                    aria-invalid={!!errorFor("keyword")}
                    aria-describedby={
                      errorFor("keyword") ? "keyword-error" : undefined
                    }
                  />
                </Field>
              ) : null}
            </div>
          </SectionCard>

          {isComment ? (
            <SectionCard
              title="Post scope"
              description="Which posts this automation watches"
            >
              <div className="flex flex-col gap-5">
                <RadioGroup
                  value={form.postScope}
                  onValueChange={(v) =>
                    set("postScope", v as FormState["postScope"])
                  }
                  className="grid-cols-1 sm:grid-cols-2"
                  aria-label="Post scope"
                >
                  <ChoiceCard
                    value="all"
                    id="scope-all"
                    icon="lucide:layout-grid"
                    title="All posts"
                    hint="Every post, including new ones."
                    checked={form.postScope === "all"}
                  />
                  <ChoiceCard
                    value="one"
                    id="scope-one"
                    icon="lucide:image"
                    title="One post"
                    hint="Only comments on the post you pick."
                    checked={form.postScope === "one"}
                  />
                </RadioGroup>

                {form.postScope === "one" ? (
                  <PostPicker
                    username={igUsername}
                    value={form.postId}
                    onChange={(v) => {
                      set("postId", extractPostId(v));
                      touch("postId");
                    }}
                    error={errorFor("postId")}
                  />
                ) : null}
              </div>
            </SectionCard>
          ) : null}

          <SectionCard
            title="Response"
            description={
              isComment
                ? "What happens when a comment matches"
                : "What gets sent back"
            }
          >
            <div className="flex flex-col gap-5">
              <Field
                id="actionType"
                label="Do"
                hint={
                  isComment &&
                  (form.actionType === "SEND_TEXT" ||
                    form.actionType === "SEND_SNIPPET")
                    ? "Sent as a DM to whoever left the comment."
                    : undefined
                }
              >
                <Select
                  value={form.actionType}
                  onValueChange={(v) => set("actionType", v as ActionType)}
                >
                  <SelectTrigger id="actionType">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SEND_TEXT">Send a text reply</SelectItem>
                    <SelectItem value="SEND_SNIPPET">
                      Send a template
                    </SelectItem>
                    <SelectItem value="ADD_TAG">
                      Add a tag to the contact
                    </SelectItem>
                    {isComment ? (
                      <>
                        <SelectItem value="HIDE_COMMENT">
                          Hide the comment
                        </SelectItem>
                        <SelectItem value="DELETE_COMMENT">
                          Delete the comment
                        </SelectItem>
                      </>
                    ) : null}
                  </SelectContent>
                </Select>
              </Field>

              {form.actionType === "SEND_TEXT" ? (
                <Field
                  id="replyText"
                  label={isComment ? "DM message" : "Reply message"}
                  required
                  error={errorFor("text")}
                  hint="Plain text. Instagram has no bold or italic, so * and _ markers are removed."
                >
                  <Textarea
                    id="replyText"
                    value={form.text}
                    onChange={(e) => set("text", e.target.value)}
                    onBlur={() => touch("text")}
                    placeholder="Halo kak, terima kasih sudah menghubungi kami"
                    rows={5}
                    aria-invalid={!!errorFor("text")}
                    aria-describedby={
                      errorFor("text") ? "replyText-error" : undefined
                    }
                  />
                </Field>
              ) : null}

              {form.actionType === "SEND_SNIPPET" ? (
                <Field
                  id="templateId"
                  label="Template"
                  required
                  error={
                    templateMissing ? errors.templateId : errorFor("templateId")
                  }
                >
                  {templatesLoading ? (
                    <div className="text-muted-foreground flex h-10 items-center gap-2 rounded-md border px-3 text-sm">
                      <Icon
                        icon="lucide:loader-2"
                        className="size-4 animate-spin"
                        aria-hidden
                      />
                      Loading templates…
                    </div>
                  ) : templatesError && templates.length === 0 ? (
                    <div
                      className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs"
                      role="alert"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Icon
                          icon="lucide:alert-circle"
                          className="text-destructive size-3.5 shrink-0"
                          aria-hidden
                        />
                        Couldn&apos;t load templates.
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={retryTemplates}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : templates.length === 0 ? (
                    <p className="text-muted-foreground rounded-lg border border-dashed px-3 py-3 text-xs">
                      No templates for this account yet. Create one on the
                      Templates page first, then come back.
                    </p>
                  ) : (
                    <Select
                      value={form.templateId}
                      onValueChange={(v) => {
                        set("templateId", v);
                        touch("templateId");
                      }}
                    >
                      <SelectTrigger
                        id="templateId"
                        aria-invalid={!!errorFor("templateId")}
                        aria-describedby={
                          errorFor("templateId")
                            ? "templateId-error"
                            : undefined
                        }
                      >
                        <SelectValue placeholder="Choose a template" />
                      </SelectTrigger>
                      <SelectContent>
                        {templates.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.displayName || t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              ) : null}

              {form.actionType === "ADD_TAG" ? (
                <Field
                  id="tag"
                  label="Tag name"
                  required
                  error={errorFor("tag")}
                >
                  <Input
                    id="tag"
                    value={form.tag}
                    onChange={(e) => set("tag", e.target.value)}
                    onBlur={() => touch("tag")}
                    placeholder="instagram_leads"
                    aria-invalid={!!errorFor("tag")}
                    aria-describedby={errorFor("tag") ? "tag-error" : undefined}
                  />
                </Field>
              ) : null}

              {MODERATION.includes(form.actionType) ? (
                <p className="text-muted-foreground flex items-start gap-2 rounded-lg border border-dashed px-3 py-3 text-xs">
                  <Icon
                    icon="lucide:shield"
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden
                  />
                  {form.actionType === "HIDE_COMMENT"
                    ? "The comment is hidden on the post. No DM is sent."
                    : "The comment is deleted from the post. No DM is sent."}
                </p>
              ) : null}
            </div>
          </SectionCard>

          {isComment ? (
            <SectionCard
              title="Options"
              description="Extras for comment automations"
            >
              <Field
                id="publicReply"
                label="Public reply to the comment"
                optional
                hint="Posted publicly under the comment, but only after the DM is delivered. Instagram allows one DM per comment, within 7 days."
              >
                <Input
                  id="publicReply"
                  value={form.publicReplyText}
                  onChange={(e) => set("publicReplyText", e.target.value)}
                  placeholder="oke kak aku udah DM yaa"
                />
              </Field>
            </SectionCard>
          ) : null}
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <section className="bg-card flex flex-col rounded-xl border shadow-sm">
            <header className="flex items-center justify-between gap-3 border-b px-5 py-4">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-semibold tracking-tight">
                  Preview
                </h2>
                <p className="text-muted-foreground text-xs">
                  What the customer sees on Instagram
                </p>
              </div>
              <Icon
                icon="brand:instagram"
                className="size-4 shrink-0"
                aria-label="Instagram"
              />
            </header>
            <div className="p-5">
              <RulePreview
                isComment={isComment}
                accountName={account?.username || igUsername || channel.name}
                accountAvatar={proxiedImageUrl(account?.avatar)}
                accountVerified={account?.isVerified}
                viewerName={viewer?.username || PREVIEW_VIEWER}
                viewerAvatar={proxiedImageUrl(viewer?.avatar)}
                incoming={form.keyword.trim()}
                publicReply={isComment ? form.publicReplyText.trim() : ""}
                dm={dmPreview}
                moderation={
                  form.actionType === "HIDE_COMMENT"
                    ? "hide"
                    : form.actionType === "DELETE_COMMENT"
                      ? "delete"
                      : null
                }
                tag={
                  form.actionType === "ADD_TAG" ? form.tag.trim() : undefined
                }
              />
            </div>
          </section>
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
            ) : editing ? (
              "No changes yet"
            ) : (
              "New automations start switched on."
            )}
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={leave}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isPending || (!!editing && !isDirty)}
            >
              <Icon
                icon={
                  isPending
                    ? "lucide:loader-2"
                    : editing
                      ? "lucide:save"
                      : "lucide:plus"
                }
                className={cn("size-4", isPending && "animate-spin")}
                aria-hidden
              />
              {isPending
                ? editing
                  ? "Saving…"
                  : "Creating…"
                : editing
                  ? "Save changes"
                  : "Create automation"}
            </Button>
          </div>
        </div>
      </form>

      <AlertDialog open={confirmLeave} onOpenChange={setConfirmLeave}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              What you changed on this automation will be lost. This can&apos;t
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                saved.current = true;
                onLeave();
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
