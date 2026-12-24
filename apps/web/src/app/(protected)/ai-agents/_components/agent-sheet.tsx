"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch, type Control } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { SectionCard } from "@/components/analytics/section-card";
import { ErrorState } from "@/components/error-state";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  createAiAgentConfig,
  updateAiAgentConfig,
} from "@/services/ai-agent-config";
import type {
  TCreateAiAgentConfigRequest,
  TUpdateAiAgentConfigRequest,
} from "@/services/ai-agent-config/types";
import { cn } from "@/utils/classname";
import {
  AGENTS_KEY,
  AVAILABLE_MODELS,
  LANGUAGES,
  agentKey,
  agentTypeOf,
  errorMessage,
  useAgent,
  type Agent,
} from "./agent-parts";

export type SheetTarget =
  { mode: "create" } | { mode: "edit"; id: string; name: string };

const schema = z.object({
  name: z.string().trim().min(1, "Give the agent a name"),
  description: z.string(),
  agentType: z.enum(["KNOWLEDGE", "CRM", "SUPPORT", "CUSTOM"]),
  isActive: z.boolean(),
  systemPrompt: z
    .string()
    .trim()
    .min(1, "Write the instructions this agent follows"),
  language: z.string().min(1, "Choose a language"),
  isFormal: z.boolean(),
  welcomeMessage: z.string(),
  fallbackMessage: z.string(),
  escalationMessage: z.string(),
  knowledgeContext: z.string(),
  forbiddenTopics: z.string(),
  modelOverride: z.string().nullable(),
  temperatureOverride: z.number().min(0).max(2).nullable(),
  maxTokensOverride: z
    .number()
    .int("Use a whole number")
    .positive("Use a number above 0")
    .nullable(),
  ragEnabledOverride: z.boolean().nullable(),
});

type FormValues = z.infer<typeof schema>;
type FieldName = keyof FormValues;

const DEFAULTS: FormValues = {
  name: "",
  description: "",
  agentType: "CUSTOM",
  isActive: true,
  systemPrompt:
    "You are the customer service agent for our store. Answer briefly, warmly and clearly.",
  language: "en",
  isFormal: false,
  welcomeMessage: "",
  fallbackMessage: "",
  escalationMessage: "",
  knowledgeContext: "",
  forbiddenTopics: "",
  modelOverride: null,
  temperatureOverride: null,
  maxTokensOverride: null,
  ragEnabledOverride: null,
};

const toValues = (a: Agent): FormValues => ({
  name: a.name ?? "",
  description: a.description ?? "",
  agentType: agentTypeOf(a.agentType).value,
  isActive: a.isActive ?? true,
  systemPrompt: a.systemPrompt ?? "",
  language: a.language || "en",
  isFormal: a.isFormal ?? true,
  welcomeMessage: a.welcomeMessage ?? "",
  fallbackMessage: a.fallbackMessage ?? "",
  escalationMessage: a.escalationMessage ?? "",
  knowledgeContext: a.knowledgeContext ?? "",
  forbiddenTopics: a.forbiddenTopics ?? "",
  modelOverride: a.modelOverride || null,
  temperatureOverride: a.temperatureOverride ?? null,
  maxTokensOverride: a.maxTokensOverride ?? null,
  ragEnabledOverride: a.ragEnabledOverride ?? null,
});

const text = (v: string) => v.trim() || null;

// null clears a column; the backend accepts it but the service types predate that.
const toBody = (v: FormValues) => ({
  name: v.name,
  description: text(v.description),
  agentType: v.agentType,
  isActive: v.isActive,
  systemPrompt: v.systemPrompt,
  language: v.language,
  isFormal: v.isFormal,
  welcomeMessage: text(v.welcomeMessage),
  fallbackMessage: text(v.fallbackMessage),
  escalationMessage: text(v.escalationMessage),
  knowledgeContext: text(v.knowledgeContext),
  forbiddenTopics: text(v.forbiddenTopics),
});

const toOverrides = (v: FormValues) => ({
  modelOverride: v.modelOverride,
  temperatureOverride: v.temperatureOverride,
  maxTokensOverride: v.maxTokensOverride,
  ragEnabledOverride: v.ragEnabledOverride,
});

const ROW =
  "flex flex-col gap-3 space-y-0 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6";

function RowText({
  label,
  description,
}: {
  label: string;
  description: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <FormLabel className="text-sm font-medium">{label}</FormLabel>
      <FormDescription className="text-xs">{description}</FormDescription>
      <FormMessage className="text-xs" />
    </div>
  );
}

function Count({ value }: { value: string }) {
  return (
    <span className="text-muted-foreground text-xs tabular-nums">
      {value.length.toLocaleString("en-US")}{" "}
      {value.length === 1 ? "character" : "characters"}
    </span>
  );
}

function TextField({
  control,
  name,
  label,
  hint,
  placeholder,
  rows = 3,
  required,
  counted,
  className,
}: {
  control: Control<FormValues>;
  name:
    | "systemPrompt"
    | "welcomeMessage"
    | "fallbackMessage"
    | "escalationMessage"
    | "knowledgeContext"
    | "forbiddenTopics";
  label: string;
  hint: string;
  placeholder?: string;
  rows?: number;
  required?: boolean;
  counted?: boolean;
  className?: string;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <div className="flex items-center justify-between gap-2">
            <FormLabel>
              {label}
              {required ? <span className="text-destructive"> *</span> : null}
            </FormLabel>
            {counted ? <Count value={field.value} /> : null}
          </div>
          <FormControl>
            <Textarea
              {...field}
              rows={rows}
              placeholder={placeholder}
              className={cn("resize-y leading-relaxed", className)}
            />
          </FormControl>
          <FormMessage className="text-xs" />
          <FormDescription className="text-xs">{hint}</FormDescription>
        </FormItem>
      )}
    />
  );
}

function OpenAiModelItem({ value, label }: { value: string; label: string }) {
  return (
    <SelectItem value={value}>
      <span className="flex items-center gap-2">
        <Icon icon="logos:openai-icon" className="size-3.5" aria-hidden />
        {label}
      </span>
    </SelectItem>
  );
}

function AgentForm({
  initial,
  agentId,
  onDirtyChange,
  onBusyChange,
  onCancel,
  onDone,
}: {
  initial: FormValues;
  agentId: string | null;
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
  onCancel: () => void;
  onDone: (next?: SheetTarget) => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = !!agentId;
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial,
    mode: "onTouched",
  });
  const { isDirty, isSubmitting, submitCount, errors } = form.formState;
  const errorCount = Object.keys(errors).length;

  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);
  useEffect(() => onBusyChange(isSubmitting), [isSubmitting, onBusyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const model = useWatch({ control: form.control, name: "modelOverride" });
  const models = useMemo(
    () =>
      model && !AVAILABLE_MODELS.some((m) => m.value === model)
        ? [
            ...AVAILABLE_MODELS,
            {
              value: model,
              label: model,
              description: "Currently saved model",
            },
          ]
        : AVAILABLE_MODELS,
    [model],
  );
  const languages = useMemo(
    () =>
      initial.language && !LANGUAGES.some((l) => l.value === initial.language)
        ? [
            ...LANGUAGES,
            { value: initial.language, label: initial.language.toUpperCase() },
          ]
        : LANGUAGES,
    [initial.language],
  );

  const refresh = (id?: string) => {
    queryClient.invalidateQueries({ queryKey: AGENTS_KEY });
    // Channel cards on AI Configuration show the agent's name.
    queryClient.invalidateQueries({ queryKey: ["channels"] });
    if (id) queryClient.invalidateQueries({ queryKey: agentKey(id) });
  };

  const showServerErrors = (err: unknown) => {
    const list =
      (err as { errors?: { field?: string; message?: string }[] } | null)
        ?.errors ?? [];
    for (const e of list) {
      if (e.field && e.field in initial)
        form.setError(e.field as FieldName, { message: e.message });
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    const body = toBody(values);
    const overrides = toOverrides(values);
    if (isEdit && agentId) {
      try {
        await updateAiAgentConfig(agentId, {
          ...body,
          ...overrides,
        } as unknown as TUpdateAiAgentConfigRequest);
        form.reset(values);
        refresh(agentId);
        toast.success(`Saved ${values.name}`);
        onDone();
      } catch (err) {
        showServerErrors(err);
        toast.error(
          `Couldn't save ${values.name}. Your edits are still here.`,
          { description: errorMessage(err) },
        );
      }
      return;
    }

    let createdId: string | undefined;
    try {
      const res = await createAiAgentConfig(
        body as unknown as TCreateAiAgentConfigRequest,
      );
      createdId = res.content?.id;
    } catch (err) {
      showServerErrors(err);
      toast.error(
        `Couldn't create ${values.name}. Your edits are still here.`,
        { description: errorMessage(err) },
      );
      return;
    }

    // Create ignores model settings server-side, so they're applied with a follow-up update.
    const hasOverrides = Object.values(overrides).some((v) => v !== null);
    if (createdId && hasOverrides) {
      try {
        await updateAiAgentConfig(
          createdId,
          overrides as unknown as TUpdateAiAgentConfigRequest,
        );
      } catch (err) {
        form.reset(values);
        refresh(createdId);
        toast.error(
          `${values.name} was created, but its model settings didn't save.`,
          {
            description: `${errorMessage(err)}. Set them again and save.`,
          },
        );
        onDone({ mode: "edit", id: createdId, name: values.name });
        return;
      }
    }
    form.reset(values);
    refresh(createdId);
    toast.success(`Created ${values.name}`);
    onDone();
  });

  return (
    <Form {...form}>
      <form
        onSubmit={onSubmit}
        noValidate
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="bg-muted/30 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="flex flex-col gap-4">
            <SectionCard
              title="Identity"
              description="How the team recognises this agent."
            >
              <div className="flex flex-col gap-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Name<span className="text-destructive"> *</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          placeholder="e.g. Customer support"
                          autoComplete="off"
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Description</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          placeholder="What this agent is for"
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="isActive"
                  render={({ field }) => (
                    <FormItem className={cn(ROW, "border-t pt-4")}>
                      <RowText
                        label="Active"
                        description="Inactive agents stay saved but don't answer anyone."
                      />
                      <div className="flex shrink-0 items-center gap-2">
                        <FormControl>
                          <Switch
                            checked={field.value}
                            onCheckedChange={field.onChange}
                          />
                        </FormControl>
                        <span className="text-muted-foreground w-12 text-xs">
                          {field.value ? "On" : "Off"}
                        </span>
                      </div>
                    </FormItem>
                  )}
                />
              </div>
            </SectionCard>

            <SectionCard
              title="Instructions"
              description="The prompt that shapes every reply, and the voice it's written in."
            >
              <div className="flex flex-col gap-4">
                <TextField
                  control={form.control}
                  name="systemPrompt"
                  label="System prompt"
                  hint="Who the agent is, what it helps with, and how it should behave."
                  placeholder="You are the customer service agent for…"
                  rows={12}
                  className="min-h-64 font-mono text-[13px]"
                  required
                  counted
                />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="language"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Reply language</FormLabel>
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <FormControl>
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Choose a language" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {languages.map((l) => (
                              <SelectItem key={l.value} value={l.value}>
                                {l.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage className="text-xs" />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="isFormal"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Tone</FormLabel>
                        <FormControl>
                          <ToggleGroup
                            type="single"
                            variant="outline"
                            className="justify-start"
                            value={field.value ? "formal" : "casual"}
                            onValueChange={(v) =>
                              v && field.onChange(v === "formal")
                            }
                          >
                            <ToggleGroupItem
                              value="formal"
                              className="flex-1 sm:flex-none sm:px-4"
                            >
                              Formal
                            </ToggleGroupItem>
                            <ToggleGroupItem
                              value="casual"
                              className="flex-1 sm:flex-none sm:px-4"
                            >
                              Casual
                            </ToggleGroupItem>
                          </ToggleGroup>
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>
              </div>
            </SectionCard>

            <SectionCard
              title="Knowledge"
              description="Extra context the agent can rely on, and what it must stay away from."
            >
              <div className="flex flex-col gap-4">
                <TextField
                  control={form.control}
                  name="knowledgeContext"
                  label="Business context"
                  hint="FAQs, product facts or policies added to every conversation."
                  placeholder="Opening hours, product list, fees…"
                  rows={6}
                  counted
                />
                <TextField
                  control={form.control}
                  name="forbiddenTopics"
                  label="Topics to avoid"
                  hint="The agent declines these. Leave empty to only avoid off-topic chat."
                  placeholder="Politics, other brands, medical advice…"
                  rows={2}
                />
              </div>
            </SectionCard>

            <SectionCard
              title="Set replies"
              description="Fixed lines the agent uses in specific moments. All optional."
            >
              <div className="flex flex-col gap-4">
                <TextField
                  control={form.control}
                  name="welcomeMessage"
                  label="Welcome message"
                  hint="Sent when a new chat starts."
                  placeholder="Hi! How can we help today?"
                  rows={2}
                />
                <TextField
                  control={form.control}
                  name="fallbackMessage"
                  label="Can't answer"
                  hint="Used when the agent has no answer."
                  placeholder="Sorry, let me check with the team and get back to you."
                  rows={2}
                />
                <TextField
                  control={form.control}
                  name="escalationMessage"
                  label="Handing over to a person"
                  hint="Sent when the chat is escalated to your team."
                  placeholder="I'm connecting you with one of our team now."
                  rows={2}
                />
              </div>
            </SectionCard>

            <SectionCard
              title="Model"
              description="Leave on default to follow AI Configuration."
              action={
                <Link
                  href="/ai-configuration"
                  className="text-muted-foreground hover:text-foreground text-xs font-medium underline-offset-4 hover:underline"
                >
                  View defaults
                </Link>
              }
            >
              <div className="flex flex-col divide-y">
                <FormField
                  control={form.control}
                  name="modelOverride"
                  render={({ field }) => (
                    <FormItem className={ROW}>
                      <RowText
                        label="Model"
                        description={
                          models.find((m) => m.value === field.value)
                            ?.description ?? "Uses the default model."
                        }
                      />
                      <Select
                        value={field.value ?? "__default__"}
                        onValueChange={(v) =>
                          field.onChange(v === "__default__" ? null : v)
                        }
                      >
                        <FormControl>
                          <SelectTrigger className="h-9 w-full sm:w-48">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="__default__">
                            Default model
                          </SelectItem>
                          {models.map((m) => (
                            <OpenAiModelItem
                              key={m.value}
                              value={m.value}
                              label={m.label}
                            />
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="temperatureOverride"
                  render={({ field }) => (
                    <FormItem className={ROW}>
                      <RowText
                        label="Temperature"
                        description="Lower is focused and consistent, higher is more varied."
                      />
                      <div className="flex shrink-0 items-center gap-3">
                        <Switch
                          checked={field.value !== null}
                          onCheckedChange={(on) =>
                            field.onChange(on ? 0.7 : null)
                          }
                          aria-label="Use a custom temperature"
                        />
                        <FormControl>
                          <Slider
                            className="w-32"
                            min={0}
                            max={2}
                            step={0.1}
                            disabled={field.value === null}
                            value={[field.value ?? 0.7]}
                            onValueChange={(val) => field.onChange(val[0])}
                            aria-label="Temperature"
                          />
                        </FormControl>
                        <span className="w-14 text-right text-sm font-medium tabular-nums">
                          {field.value === null ? (
                            <span className="text-muted-foreground text-xs font-normal">
                              Default
                            </span>
                          ) : (
                            field.value.toFixed(1)
                          )}
                        </span>
                      </div>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="maxTokensOverride"
                  render={({ field }) => (
                    <FormItem className={ROW}>
                      <RowText
                        label="Max reply length"
                        description="Leave empty to use the default limit."
                      />
                      <div className="flex shrink-0 items-center gap-2">
                        <FormControl>
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            placeholder="Default"
                            className="h-9 w-28 tabular-nums"
                            name={field.name}
                            ref={field.ref}
                            onBlur={field.onBlur}
                            value={field.value ?? ""}
                            onChange={(e) =>
                              field.onChange(
                                e.target.value === ""
                                  ? null
                                  : Number(e.target.value),
                              )
                            }
                          />
                        </FormControl>
                        <span className="text-muted-foreground w-12 text-xs">
                          tokens
                        </span>
                      </div>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="ragEnabledOverride"
                  render={({ field }) => (
                    <FormItem className={ROW}>
                      <RowText
                        label="Search the knowledge base"
                        description="Look up knowledge snippets before replying."
                      />
                      <Select
                        value={
                          field.value === null
                            ? "default"
                            : field.value
                              ? "on"
                              : "off"
                        }
                        onValueChange={(v) =>
                          field.onChange(v === "default" ? null : v === "on")
                        }
                      >
                        <FormControl>
                          <SelectTrigger className="h-9 w-full sm:w-48">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="default">Default</SelectItem>
                          <SelectItem value="on">On for this agent</SelectItem>
                          <SelectItem value="off">
                            Off for this agent
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
              </div>
            </SectionCard>
          </div>
        </div>

        <div className="bg-background flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p
            className="text-muted-foreground flex items-center gap-1.5 text-xs"
            role="status"
          >
            {submitCount > 0 && errorCount > 0 ? (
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
            ) : isEdit ? (
              "No changes yet"
            ) : null}
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || (isEdit && !isDirty)}
            >
              <Icon
                icon={
                  isSubmitting
                    ? "lucide:loader-2"
                    : isEdit
                      ? "lucide:save"
                      : "lucide:plus"
                }
                className={cn("size-4", isSubmitting && "animate-spin")}
                aria-hidden
              />
              {isSubmitting
                ? "Saving…"
                : isEdit
                  ? "Save changes"
                  : "Create agent"}
            </Button>
          </div>
        </div>
      </form>
    </Form>
  );
}

function FormSkeleton() {
  return (
    <div
      className="bg-muted/30 flex-1 overflow-hidden px-4 py-5 sm:px-6"
      aria-busy="true"
    >
      <div className="flex flex-col gap-4">
        {[3, 2].map((fields, card) => (
          <div key={card} className="bg-card rounded-xl border shadow-sm">
            <div className="flex flex-col gap-1.5 border-b px-5 py-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-56" />
            </div>
            <div className="flex flex-col gap-4 p-5">
              {Array.from({ length: fields }).map((_, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton
                    className={cn(
                      "w-full",
                      card === 1 && i === 0 ? "h-48" : "h-10",
                    )}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function EditBody({
  id,
  formProps,
}: {
  id: string;
  formProps: Omit<Parameters<typeof AgentForm>[0], "initial" | "agentId">;
}) {
  const { data, isLoading, isError, isFetching, refetch } = useAgent(id);
  const agent = data?.content;

  if (isLoading) return <FormSkeleton />;
  if (isError || !agent) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <ErrorState
          title="Couldn't load this agent"
          description="Its settings didn't load, so there's nothing to edit yet. Nothing was changed."
          onRetry={() => refetch()}
          retryLabel={isFetching ? "Retrying…" : "Retry"}
        />
      </div>
    );
  }
  return (
    <AgentForm
      key={agent.id}
      initial={toValues(agent)}
      agentId={agent.id}
      {...formProps}
    />
  );
}

export function AgentSheet({
  target,
  onTargetChange,
}: {
  target: SheetTarget | null;
  onTargetChange: (next: SheetTarget | null) => void;
}) {
  const dirty = useRef(false);
  const busy = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Keeps the last content rendered while the sheet animates closed; the session remounts the form on every open.
  const [last, setLast] = useState<SheetTarget | null>(target);
  const [session, setSession] = useState(0);
  if (target && target !== last) {
    setLast(target);
    setSession((s) => s + 1);
  }
  const view = target ?? last;

  const close = () => {
    dirty.current = false;
    onTargetChange(null);
  };
  const requestClose = () => {
    if (busy.current) return;
    if (dirty.current) setConfirmDiscard(true);
    else close();
  };

  const formProps = {
    onDirtyChange: (d: boolean) => {
      dirty.current = d;
    },
    onBusyChange: (b: boolean) => {
      busy.current = b;
    },
    onCancel: requestClose,
    onDone: (next?: SheetTarget) => {
      dirty.current = false;
      onTargetChange(next ?? null);
    },
  };

  return (
    <>
      <Sheet open={!!target} onOpenChange={(open) => !open && requestClose()}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
          <SheetHeader className="space-y-1 border-b px-4 py-4 pr-12 text-left sm:px-6">
            <SheetTitle className="text-base tracking-tight">
              {view?.mode === "edit" ? `Edit ${view.name}` : "New agent"}
            </SheetTitle>
            <SheetDescription className="text-xs">
              {view?.mode === "edit"
                ? "Changes apply to every channel that uses this agent."
                : "Set up a persona, then pick it for a channel in AI Configuration."}
            </SheetDescription>
          </SheetHeader>
          {view?.mode === "edit" ? (
            <EditBody
              key={`${view.id}:${session}`}
              id={view.id}
              formProps={formProps}
            />
          ) : view ? (
            <AgentForm
              key={`new:${session}`}
              initial={DEFAULTS}
              agentId={null}
              {...formProps}
            />
          ) : null}
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              What you changed on this agent will be lost. This can&apos;t be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={close}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
