"use client";

import { CRM_AI_LANGUAGE_AUTO, parseModelRef } from "@palaloe/contracts";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { toast } from "sonner";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm, useWatch, type Control } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { AgentFace } from "@/components/agent-face";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { RowMenu } from "@/components/list";
import { ModelPicker } from "@/components/model-picker";
import { AiOffNotice } from "@/components/onboarding/ai-off-notice";
import { Page } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { inWords, t } from "@/i18n";
import {
  createAiAgentConfig,
  updateAiAgentConfig,
} from "@/services/ai-agent-config";
import type {
  TCreateAiAgentConfigRequest,
  TUpdateAiAgentConfigRequest,
} from "@/services/ai-agent-config/types";
import { useAiProviders } from "@/services/ai-providers";
import { cn } from "@/utils/classname";
import { AnswersOn } from "./answers-on";
import {
  AGENTS_KEY,
  LANGUAGES,
  agentKey,
  agentTypeOf,
  errorMessage,
  useAgent,
  useDeleteAgent,
  type Agent,
} from "./agent-parts";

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
  splitsReplies: z.boolean(),
  staysOnTopic: z.boolean(),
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

const DEFAULTS = inWords((): FormValues => ({
  name: "",
  description: "",
  agentType: "CUSTOM",
  isActive: true,
  systemPrompt: t(
    "You are the customer service agent for our store. Answer briefly, warmly and clearly.",
  ),
  language: CRM_AI_LANGUAGE_AUTO,
  isFormal: false,
  splitsReplies: true,
  staysOnTopic: true,
  welcomeMessage: "",
  fallbackMessage: "",
  escalationMessage: "",
  knowledgeContext: "",
  forbiddenTopics: "",
  modelOverride: null,
  temperatureOverride: null,
  maxTokensOverride: null,
  ragEnabledOverride: null,
}));

const toValues = (a: Agent): FormValues => ({
  name: a.name ?? "",
  description: a.description ?? "",
  agentType: agentTypeOf(a.agentType),
  isActive: a.isActive ?? true,
  systemPrompt: a.systemPrompt ?? "",
  language: a.language || "en",
  isFormal: a.isFormal ?? true,
  splitsReplies: a.splitsReplies ?? true,
  staysOnTopic: a.staysOnTopic ?? true,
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
  splitsReplies: v.splitsReplies,
  staysOnTopic: v.staysOnTopic,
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

/** Text one writes on the page itself: no box until it is being written. */
const ON_PAGE =
  "field-sizing-content w-full resize-none rounded-lg bg-transparent outline-none transition-[background-color,box-shadow] duration-(--duration-fast) placeholder:text-subtle-foreground/70 hover:bg-accent/50 focus:bg-background focus:shadow-[0_0_0_1px_var(--input),0_0_0_4px_color-mix(in_srgb,var(--foreground)_6%,transparent)]";

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <FormLabel className="text-subtle-foreground text-xs font-medium">
      {children}
    </FormLabel>
  );
}

function Prose({
  control,
  name,
  label,
  placeholder,
  className,
}: {
  control: Control<FormValues>;
  name: "systemPrompt" | "knowledgeContext" | "forbiddenTopics";
  label: string;
  placeholder: string;
  className?: string;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="gap-1">
          <Heading>{label}</Heading>
          <FormControl>
            <textarea
              {...field}
              rows={1}
              placeholder={placeholder}
              className={cn(
                ON_PAGE,
                "touch:text-base -mx-2.5 w-[calc(100%+1.25rem)] px-2.5 py-1.5 text-[0.9375rem] leading-6",
                className,
              )}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** One of its set replies, as the bubble it will be. */
function Reply({
  control,
  name,
  when,
  placeholder,
}: {
  control: Control<FormValues>;
  name: "welcomeMessage" | "fallbackMessage" | "escalationMessage";
  when: string;
  placeholder: string;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="grid gap-x-4 gap-y-1 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:items-start">
          <FormLabel className="text-muted-foreground font-normal sm:h-9">
            {when}
          </FormLabel>
          <div className="flex min-w-0 flex-col gap-1">
            <FormControl>
              <textarea
                {...field}
                rows={1}
                placeholder={placeholder}
                className={cn(
                  "placeholder:text-subtle-foreground focus-visible:ring-ring/15 field-sizing-content max-w-full min-w-48 resize-none self-start rounded-2xl rounded-bl-md px-3.5 py-2 text-sm transition-colors outline-none focus-visible:ring-3",
                  field.value.trim()
                    ? "bg-brand-soft"
                    : "border-input border border-dashed bg-transparent",
                )}
              />
            </FormControl>
            <FormMessage />
          </div>
        </FormItem>
      )}
    />
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <FormItem className="min-h-11 flex-row items-center justify-between gap-4 space-y-0">
      <FormLabel className="text-muted-foreground font-normal">
        {label}
      </FormLabel>
      <div className="flex min-w-0 items-center justify-end gap-2">
        {children}
      </div>
    </FormItem>
  );
}

const PILL = "h-7 px-2";

function AgentEditor({ agent }: { agent: Agent | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isEdit = agent !== null;
  const [initial] = useState(() => (agent ? toValues(agent) : DEFAULTS()));
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial,
    mode: "onTouched",
  });
  const { isDirty, isSubmitting } = form.formState;
  const [on, model] = useWatch({
    control: form.control,
    name: ["isActive", "modelOverride"],
  });
  const { data: providers } = useAiProviders();
  // Claude's models set their own.
  const runsOn = parseModelRef(model ?? providers?.defaultModel ?? "");
  const hasCreativity = runsOn?.provider !== "anthropic";
  const removal = useDeleteAgent({
    onDeleted: () => router.push("/ai-agents"),
  });

  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const refresh = (id?: string) => {
    queryClient.invalidateQueries({ queryKey: AGENTS_KEY });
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
    const body = { ...toBody(values), ...toOverrides(values) };
    try {
      if (agent) {
        await updateAiAgentConfig(
          agent.id,
          body as unknown as TUpdateAiAgentConfigRequest,
        );
        form.reset(values);
        refresh(agent.id);
        toast.success(t("Saved"));
        return;
      }
      const res = await createAiAgentConfig(
        body as unknown as TCreateAiAgentConfigRequest,
      );
      form.reset(values);
      refresh();
      router.replace(
        res.content?.id ? `/ai-agents/${res.content.id}` : "/ai-agents",
      );
    } catch (err) {
      showServerErrors(err);
      toast.error(t("Couldn't save the agent"), {
        description: errorMessage(err),
      });
    }
  });

  /** On and off is said at once, not saved with the rest. */
  const toggle = async (next: boolean) => {
    form.setValue("isActive", next, { shouldDirty: !isEdit });
    if (!agent) return;
    try {
      await updateAiAgentConfig(agent.id, { isActive: next });
      form.resetField("isActive", { defaultValue: next });
      refresh(agent.id);
    } catch (err) {
      form.setValue("isActive", !next);
      toast.error(next ? t("Couldn't turn it on") : t("Couldn't turn it off"), {
        description: errorMessage(err),
      });
    }
  };

  const seed = agent?.id ?? "new";
  return (
    <Form {...form}>
      <form onSubmit={onSubmit} noValidate className="contents">
        <Page
          back={{ href: "/ai-agents", label: t("Agents") }}
          title={agent?.name ?? t("New agent")}
          actions={
            agent ? (
              <RowMenu label={t("More actions")}>
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => removal.ask(agent)}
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
              <Button type="submit" size="sm" isLoading={isSubmitting}>
                {t("Create")}
              </Button>
            )
          }
          asideClassName="px-(--gutter) lg:px-6"
          aside={
            <div className="flex flex-col gap-7 py-6 lg:sticky lg:top-14 lg:py-9">
              {agent ? <AnswersOn agentId={agent.id} /> : null}
              <section>
                <h2 className="text-subtle-foreground mb-1 text-xs font-medium">
                  {t("How it speaks")}
                </h2>
                <FormField
                  control={form.control}
                  name="language"
                  render={({ field }) => (
                    <Fact label={t("Language")}>
                      <Segmented
                        label={t("Language")}
                        className="h-8"
                        value={field.value}
                        onChange={field.onChange}
                        options={LANGUAGES()}
                      />
                    </Fact>
                  )}
                />
                <FormField
                  control={form.control}
                  name="isFormal"
                  render={({ field }) => (
                    <Fact label={t("Tone")}>
                      <Segmented
                        label={t("Tone")}
                        className="h-8"
                        value={field.value ? "formal" : "casual"}
                        onChange={(tone) => field.onChange(tone === "formal")}
                        options={[
                          { value: "casual", label: t("Casual") },
                          { value: "formal", label: t("Formal") },
                        ]}
                      />
                    </Fact>
                  )}
                />
                <FormField
                  control={form.control}
                  name="splitsReplies"
                  render={({ field }) => (
                    <Fact label={t("Splits long replies")}>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        aria-label={t(
                          "Splits long replies into several messages",
                        )}
                      />
                    </Fact>
                  )}
                />
                <FormField
                  control={form.control}
                  name="staysOnTopic"
                  render={({ field }) => (
                    <Fact label={t("Only about your shop")}>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        aria-label={t(
                          "Declines what has nothing to do with your shop",
                        )}
                      />
                    </Fact>
                  )}
                />
              </section>
              <section>
                <h2 className="text-subtle-foreground mb-1 text-xs font-medium">
                  {t("Model")}
                </h2>
                <FormField
                  control={form.control}
                  name="modelOverride"
                  render={({ field }) => (
                    <FormItem className="py-1">
                      <ModelPicker
                        value={field.value}
                        onChange={field.onChange}
                        emptyLabel={t("Same as the others")}
                        className="w-full"
                      />
                    </FormItem>
                  )}
                />
                {hasCreativity ? (
                  <FormField
                    control={form.control}
                    name="temperatureOverride"
                    render={({ field }) => (
                      <Fact label={t("Creativity")}>
                        {field.value === null ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            className={PILL}
                            onClick={() => field.onChange(0.7)}
                          >
                            {t("Default")}
                          </Button>
                        ) : (
                          <>
                            <Slider
                              className="w-24"
                              min={0}
                              max={2}
                              step={0.1}
                              value={[field.value]}
                              onValueChange={(val) => field.onChange(val[0])}
                              aria-label={t("Creativity")}
                            />
                            <span className="w-6 text-right text-sm tabular-nums">
                              {field.value.toFixed(1)}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              aria-label={t("Back to the default")}
                              onClick={() => field.onChange(null)}
                              className="text-muted-foreground -mr-1.5"
                            >
                              <Icon icon="solar:close-linear" aria-hidden />
                            </Button>
                          </>
                        )}
                      </Fact>
                    )}
                  />
                ) : null}
                <FormField
                  control={form.control}
                  name="maxTokensOverride"
                  render={({ field }) => (
                    <Fact label={t("Longest reply, tokens")}>
                      <FormControl>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          placeholder={t("Default")}
                          className="h-8 w-20 text-right tabular-nums"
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
                    </Fact>
                  )}
                />
                <FormField
                  control={form.control}
                  name="ragEnabledOverride"
                  render={({ field }) => (
                    <Fact label={t("Reads your documents")}>
                      <Switch
                        checked={field.value ?? true}
                        onCheckedChange={(reads) =>
                          field.onChange(reads ? null : false)
                        }
                        aria-label={t("Reads your documents and FAQs")}
                      />
                    </Fact>
                  )}
                />
              </section>
            </div>
          }
        >
          <AiOffNotice />
          <div className="mx-auto flex w-full max-w-[44rem] flex-1 flex-col gap-9 px-(--gutter) pt-6 pb-20 sm:px-10 lg:pt-9">
            <header className="flex items-center gap-5 max-md:gap-4">
              <AgentFace seed={seed} on={on} size={64} />
              <div className="flex min-w-0 flex-1 flex-col">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem className="gap-0">
                      <FormLabel className="sr-only">{t("Name")}</FormLabel>
                      <FormControl>
                        <input
                          {...field}
                          placeholder={t("Name your agent")}
                          autoComplete="off"
                          autoFocus={!isEdit}
                          className={cn(
                            ON_PAGE,
                            "font-display -ml-2 px-2 py-0.5 text-[1.625rem] leading-9 font-bold tracking-[-0.03em] max-md:text-[1.375rem]",
                          )}
                        />
                      </FormControl>
                      <FormMessage className="mt-1" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="gap-0">
                      <FormLabel className="sr-only">
                        {t("Note for the team")}
                      </FormLabel>
                      <FormControl>
                        <input
                          {...field}
                          placeholder={t("What it is for")}
                          autoComplete="off"
                          className={cn(
                            ON_PAGE,
                            "text-muted-foreground -ml-2 px-2 py-0.5 text-sm",
                          )}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>
              <Switch
                checked={on}
                onCheckedChange={toggle}
                aria-label={t("This agent answers customers")}
              />
            </header>

            <Prose
              control={form.control}
              name="systemPrompt"
              label={t("Instructions")}
              placeholder={t("You answer customers of…")}
            />
            <Prose
              control={form.control}
              name="knowledgeContext"
              label={t("Always knows")}
              placeholder={t("Opening hours, address, payment…")}
            />
            <Prose
              control={form.control}
              name="forbiddenTopics"
              label={t("Never talks about")}
              placeholder={t("Politics, other shops…")}
            />
            <section className="flex flex-col gap-3">
              <h2 className="text-subtle-foreground text-xs font-medium">
                {t("Says")}
              </h2>
              <Reply
                control={form.control}
                name="welcomeMessage"
                when={t("First hello")}
                placeholder={t("Hi! How can we help?")}
              />
              <Reply
                control={form.control}
                name="fallbackMessage"
                when={t("Doesn't know")}
                placeholder={t("Let me check that with the team.")}
              />
              <Reply
                control={form.control}
                name="escalationMessage"
                when={t("Hands over")}
                placeholder={t("One of us will take it from here.")}
              />
            </section>
            {isEdit ? (
              <SaveBar
                show={isDirty}
                saving={isSubmitting}
                onDiscard={() => form.reset()}
              />
            ) : null}
          </div>
        </Page>
      </form>
      {removal.dialog}
    </Form>
  );
}

function Loading() {
  return (
    <Page back={{ href: "/ai-agents", label: t("Agents") }} title={t("Agent")}>
      <div
        className="mx-auto flex w-full max-w-[44rem] flex-col gap-9 px-10 pt-9"
        aria-busy="true"
      >
        <div className="flex items-center gap-5">
          <Skeleton className="size-16 rounded-full rounded-bl-lg" />
          <div className="flex flex-col gap-2.5">
            <Skeleton className="h-6 w-52" />
            <Skeleton className="h-3.5 w-72" />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          {["w-full", "w-11/12", "w-2/3"].map((width) => (
            <Skeleton key={width} className={cn("h-4", width)} />
          ))}
        </div>
      </div>
    </Page>
  );
}

/** One agent, open like a chat: who it is, what it is told, how it talks. */
export function EditAgent({ id }: { id: string }) {
  const { data, isLoading, isError, error, refetch } = useAgent(id);
  const agent = data?.content;
  if (isLoading) return <Loading />;
  if (!agent) {
    const back = { href: "/ai-agents", label: t("Agents") };
    const gone = (error as { status?: number } | null)?.status === 404;
    return (
      <Page back={back} title={t("Agent")}>
        {isError && !gone ? (
          <ErrorState
            title={t("Couldn't load this agent")}
            onRetry={() => void refetch()}
          />
        ) : (
          <EmptyState
            icon={<AgentFace seed={id} on={false} size={40} />}
            title={t("This agent is gone")}
            action={{ label: t("All agents"), href: back.href }}
          />
        )}
      </Page>
    );
  }
  return <AgentEditor key={agent.id} agent={agent} />;
}

export const NewAgent = () => <AgentEditor agent={null} />;
