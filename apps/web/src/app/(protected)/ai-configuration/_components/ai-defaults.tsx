"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch, type Control } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Icon } from "@iconify/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SectionCard } from "@/components/analytics/section-card";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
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
import {
  getAiGlobalConfig,
  updateAiGlobalConfig,
} from "@/services/ai-global-config";
import type {
  TAiGlobalConfigResponse,
  ToolConfigItem,
} from "@/services/ai-global-config/types";
import { cn } from "@/utils/classname";
import { AVAILABLE_MODELS } from "./models";
import {
  SettingList,
  SettingsGroupHeading,
  UpdatingMarker,
} from "./setting-row";

const GLOBAL_CONFIG_KEY = ["ai-global-config"] as const;

const whole = (label: string) =>
  z
    .number({ error: `Enter ${label}` })
    .int(`${label} must be a whole number`)
    .positive(`${label} must be above 0`);

const schema = z.object({
  defaultModel: z.string().min(1, "Choose a model"),
  defaultTemperature: z.number().min(0).max(2),
  defaultMaxTokens: whole("a token limit"),
  ragEnabled: z.boolean(),
  ragTopK: whole("a number of passages"),
  ragMinScore: z.number().min(0).max(1),
  maxHistoryMessages: whole("a message count"),
  autoTitleEnabled: z.boolean(),
  toolConfigs: z.array(z.custom<ToolConfigItem>()),
});

type FormValues = z.infer<typeof schema>;

const toValues = (c: TAiGlobalConfigResponse): FormValues => ({
  defaultModel: c.defaultModel,
  defaultTemperature: c.defaultTemperature,
  defaultMaxTokens: c.defaultMaxTokens,
  ragEnabled: c.ragEnabled,
  ragTopK: c.ragTopK,
  ragMinScore: c.ragMinScore,
  maxHistoryMessages: c.maxHistoryMessages,
  autoTitleEnabled: c.autoTitleEnabled,
  toolConfigs: c.toolConfigs ?? [],
});

const errorMessage = (err: unknown) =>
  (err as { message?: string } | null)?.message || "Something went wrong";

const ROW =
  "flex flex-col gap-3 space-y-0 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6";

function RowText({
  label,
  description,
}: {
  label: string;
  description: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <FormLabel className="text-sm font-medium">{label}</FormLabel>
      <FormDescription className="text-xs">{description}</FormDescription>
      <FormMessage className="text-xs" />
    </div>
  );
}

function NumberRow({
  control,
  name,
  label,
  description,
  suffix,
  disabled,
}: {
  control: Control<FormValues>;
  name: "defaultMaxTokens" | "ragTopK" | "maxHistoryMessages";
  label: string;
  description: string;
  suffix: string;
  disabled?: boolean;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={ROW}>
          <RowText label={label} description={description} />
          <div className="flex shrink-0 items-center gap-2">
            <FormControl>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                className="h-9 w-28 tabular-nums"
                disabled={disabled}
                name={field.name}
                ref={field.ref}
                onBlur={field.onBlur}
                value={Number.isNaN(field.value) ? "" : field.value}
                onChange={(e) =>
                  field.onChange(
                    e.target.value === "" ? Number.NaN : Number(e.target.value),
                  )
                }
              />
            </FormControl>
            <span className="text-muted-foreground w-16 text-xs">{suffix}</span>
          </div>
        </FormItem>
      )}
    />
  );
}

function SliderRow({
  control,
  name,
  label,
  description,
  min,
  max,
  step,
  digits,
  disabled,
}: {
  control: Control<FormValues>;
  name: "defaultTemperature" | "ragMinScore";
  label: string;
  description: string;
  min: number;
  max: number;
  step: number;
  digits: number;
  disabled?: boolean;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={ROW}>
          <RowText label={label} description={description} />
          <div className="flex shrink-0 items-center gap-3">
            <FormControl>
              <Slider
                className="w-40"
                min={min}
                max={max}
                step={step}
                disabled={disabled}
                value={[field.value]}
                onValueChange={(val) => field.onChange(val[0])}
                aria-label={label}
              />
            </FormControl>
            <span className="w-10 text-right text-sm font-medium tabular-nums">
              {field.value.toFixed(digits)}
            </span>
          </div>
        </FormItem>
      )}
    />
  );
}

function SwitchRow({
  control,
  name,
  label,
  description,
}: {
  control: Control<FormValues>;
  name: "ragEnabled" | "autoTitleEnabled";
  label: string;
  description: string;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={ROW}>
          <RowText label={label} description={description} />
          <div className="flex shrink-0 items-center gap-2">
            <FormControl>
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            </FormControl>
            <span className="text-muted-foreground w-12 text-xs">
              {field.value ? "On" : "Off"}
            </span>
          </div>
        </FormItem>
      )}
    />
  );
}

function ToolsList({
  tools,
  onChange,
}: {
  tools: ToolConfigItem[];
  onChange: (next: ToolConfigItem[]) => void;
}) {
  if (tools.length === 0) {
    return (
      <EmptyState
        icon={<Icon icon="lucide:wrench" className="size-10" aria-hidden />}
        title="No tools yet"
        description="Tools appear here once the AI service registers them."
        className="py-8"
      />
    );
  }
  const patch = (name: string, change: Partial<ToolConfigItem>) =>
    onChange(tools.map((t) => (t.name === name ? { ...t, ...change } : t)));

  return (
    <SettingList>
      {tools.map((tool) => (
        <div
          key={tool.name}
          className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-mono text-sm">{tool.name}</span>
            <p className="text-muted-foreground text-xs">
              {tool.description || "No description."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Select
              value={tool.accessLevel}
              onValueChange={(val) =>
                patch(tool.name, {
                  accessLevel: val as ToolConfigItem["accessLevel"],
                })
              }
            >
              <SelectTrigger
                className="h-9 w-44"
                aria-label={`Who can use ${tool.name}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="EXTERNAL">
                  <span className="flex items-center gap-1.5">
                    <Icon
                      icon="lucide:globe"
                      className="size-3.5"
                      aria-hidden
                    />
                    Customers + team
                  </span>
                </SelectItem>
                <SelectItem value="INTERNAL">
                  <span className="flex items-center gap-1.5">
                    <Icon icon="lucide:lock" className="size-3.5" aria-hidden />
                    Team only
                  </span>
                </SelectItem>
              </SelectContent>
            </Select>
            <Switch
              checked={tool.enabled}
              onCheckedChange={(enabled) => patch(tool.name, { enabled })}
              aria-label={`${tool.name} enabled`}
            />
            <span className="text-muted-foreground w-12 text-xs">
              {tool.enabled ? "On" : "Off"}
            </span>
          </div>
        </div>
      ))}
    </SettingList>
  );
}

function DefaultsSkeleton() {
  const card = (rows: number, key: number, className?: string) => (
    <div
      key={key}
      className={cn("bg-card rounded-xl border shadow-sm", className)}
    >
      <div className="flex flex-col gap-1.5 border-b px-5 py-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-52" />
      </div>
      <div className="flex flex-col divide-y p-5">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-6 py-4 first:pt-0 last:pb-0"
          >
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
            <Skeleton className="h-9 w-32" />
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2" aria-busy="true">
      {card(3, 0)}
      {card(3, 1)}
      {card(2, 2)}
      {card(3, 3)}
    </div>
  );
}

function DefaultsForm({ data }: { data: TAiGlobalConfigResponse }) {
  const queryClient = useQueryClient();
  const save = useMutation({ mutationFn: updateAiGlobalConfig });
  const [confirmExposed, setConfirmExposed] = useState<string[] | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(data),
  });
  const { isDirty } = form.formState;

  // Refetches only refresh the form when there are no unsaved edits to overwrite.
  useEffect(() => {
    if (!form.formState.isDirty) form.reset(toValues(data));
  }, [data, form]);

  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const [ragEnabled, model, watchedTools] = useWatch({
    control: form.control,
    name: ["ragEnabled", "defaultModel", "toolConfigs"],
  });
  const tools = watchedTools ?? [];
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

  const submit = (values: FormValues) => {
    save.mutate(values, {
      onSuccess: (res) => {
        if (res.content) {
          queryClient.setQueryData(GLOBAL_CONFIG_KEY, res.content);
          form.reset(toValues(res.content));
        } else {
          form.reset(values);
        }
        toast.success("AI defaults saved");
      },
      onError: (err) =>
        toast.error("Couldn't save AI defaults. Your edits are still here.", {
          description: errorMessage(err),
        }),
    });
  };

  const onSave = form.handleSubmit((values) => {
    // Opening a tool to customers changes what strangers can trigger, so it gets a second look.
    const before = new Map((data.toolConfigs ?? []).map((t) => [t.name, t]));
    const exposed = values.toolConfigs
      .filter((t) => t.enabled && t.accessLevel === "EXTERNAL")
      .filter((t) => {
        const prev = before.get(t.name);
        return !prev || !prev.enabled || prev.accessLevel !== "EXTERNAL";
      })
      .map((t) => t.name);
    if (exposed.length) setConfirmExposed(exposed);
    else submit(values);
  });

  return (
    <>
      <Form {...form}>
        <form onSubmit={onSave} className="flex flex-col gap-6" noValidate>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <SectionCard
              title="Model"
              description="Which model writes replies, and how."
            >
              <SettingList>
                <FormField
                  control={form.control}
                  name="defaultModel"
                  render={({ field }) => (
                    <FormItem className={ROW}>
                      <RowText
                        label="Default model"
                        description={
                          models.find((m) => m.value === field.value)
                            ?.description ??
                          "Used unless an agent picks its own."
                        }
                      />
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger className="h-9 w-full sm:w-44">
                            <SelectValue placeholder="Choose a model" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {models.map((m) => (
                            <SelectItem key={m.value} value={m.value}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
                <SliderRow
                  control={form.control}
                  name="defaultTemperature"
                  label="Temperature"
                  description="Lower is focused and consistent, higher is more varied."
                  min={0}
                  max={2}
                  step={0.1}
                  digits={1}
                />
                <NumberRow
                  control={form.control}
                  name="defaultMaxTokens"
                  label="Max reply length"
                  description="The longest reply the AI can write."
                  suffix="tokens"
                />
              </SettingList>
            </SectionCard>

            <SectionCard
              title="Knowledge base"
              description="How the AI looks up answers before replying."
            >
              <SettingList>
                <SwitchRow
                  control={form.control}
                  name="ragEnabled"
                  label="Search the knowledge base"
                  description="Off means the AI answers from its model alone."
                />
                <NumberRow
                  control={form.control}
                  name="ragTopK"
                  label="Passages per question"
                  description="How many knowledge snippets the AI reads."
                  suffix="passages"
                  disabled={!ragEnabled}
                />
                <SliderRow
                  control={form.control}
                  name="ragMinScore"
                  label="Minimum relevance"
                  description="Higher only uses snippets that closely match the question."
                  min={0}
                  max={1}
                  step={0.05}
                  digits={2}
                  disabled={!ragEnabled}
                />
              </SettingList>
            </SectionCard>

            <SectionCard
              title="Conversations"
              description="What the AI remembers from a chat."
            >
              <SettingList>
                <NumberRow
                  control={form.control}
                  name="maxHistoryMessages"
                  label="Chat history"
                  description="Past messages sent to the AI as context."
                  suffix="messages"
                />
              </SettingList>
            </SectionCard>

            <SectionCard
              title="Tools"
              description="Actions the AI can take. Customers + team tools can be triggered from WhatsApp and Instagram."
            >
              <ToolsList
                tools={tools}
                onChange={(next) =>
                  form.setValue("toolConfigs", next, { shouldDirty: true })
                }
              />
            </SectionCard>
          </div>

          <div
            className={cn(
              "bg-card sticky bottom-4 z-10 flex flex-col gap-3 rounded-xl border px-4 py-3 shadow-sm transition-opacity sm:flex-row sm:items-center sm:justify-between",
              !isDirty && !save.isPending && "pointer-events-none opacity-0",
            )}
            inert={!isDirty && !save.isPending}
          >
            <span className="flex items-center gap-2 text-sm">
              <Icon
                icon="lucide:circle-dot"
                className="text-warning size-4"
                aria-hidden
              />
              Unsaved changes to AI defaults
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={save.isPending}
                onClick={() => form.reset(toValues(data))}
              >
                Discard
              </Button>
              <Button type="submit" size="sm" disabled={save.isPending}>
                <Icon
                  icon={save.isPending ? "lucide:loader-2" : "lucide:save"}
                  className={cn("size-4", save.isPending && "animate-spin")}
                  aria-hidden
                />
                {save.isPending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </div>
        </form>
      </Form>

      <AlertDialog
        open={!!confirmExposed}
        onOpenChange={(open) => !open && setConfirmExposed(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Let customers trigger{" "}
              {confirmExposed?.length === 1 ? "this tool" : "these tools"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Anyone messaging on WhatsApp or Instagram will be able to make the
              AI run{" "}
              <span className="text-foreground font-mono">
                {confirmExposed?.join(", ")}
              </span>
              .
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmExposed(null);
                submit(form.getValues());
              }}
            >
              Save changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function AiDefaults() {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: GLOBAL_CONFIG_KEY,
    queryFn: async () => (await getAiGlobalConfig()).content,
  });
  return (
    <div className="flex flex-col gap-4">
      <SettingsGroupHeading
        title="AI defaults"
        description="Used by every channel unless its agent overrides them. Save to apply."
        aside={isFetching && !isLoading ? <UpdatingMarker /> : null}
      />

      {isError && data ? (
        <div
          className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          role="alert"
        >
          <span className="flex items-center gap-2">
            <Icon
              icon="lucide:alert-circle"
              className="text-destructive size-4"
              aria-hidden
            />
            Couldn&apos;t refresh AI defaults. Showing the last loaded values.
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {isFetching ? "Retrying…" : "Retry"}
          </Button>
        </div>
      ) : null}

      {isLoading ? (
        <DefaultsSkeleton />
      ) : isError && !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load AI defaults"
            description="The saved model and knowledge settings didn't load, so nothing is shown to avoid saving wrong values."
            onRetry={() => refetch()}
          />
        </div>
      ) : !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            title="No AI defaults found"
            description="The AI service hasn't created its settings yet. Try again shortly."
            action={{ label: "Retry", onClick: () => refetch() }}
          />
        </div>
      ) : (
        <DefaultsForm data={data} />
      )}
    </div>
  );
}
