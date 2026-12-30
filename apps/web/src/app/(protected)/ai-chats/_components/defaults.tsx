"use client";

import {
  NAMED_AT,
  TEAM_MAX,
  parseModelRef,
  personKeyOf,
  personLabel,
  usernameOf,
} from "@palaloe/contracts";
import { useEffect, useState } from "react";
import { useForm, useWatch, type Control } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Chips } from "@/components/chips";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { RefreshFailed, Section } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { t, tn, tx } from "@/i18n";
import {
  getAiGlobalConfig,
  updateAiGlobalConfig,
} from "@/services/ai-global-config";
import type { TAiGlobalConfigResponse } from "@/services/ai-global-config/types";
import { useAiProviders } from "@/services/ai-providers";
import { useForgetEveryone } from "@/services/ai-reach";
import { useChannels } from "@/services/channels";
import { CHANNEL_PLATFORM, PLATFORM_META } from "@/constants/platforms";
import { cn } from "@/utils/classname";

const GLOBAL_CONFIG_KEY = ["ai-global-config"] as const;

const whole = z
  .number("Enter a whole number")
  .int("Enter a whole number")
  .positive("Use a number above 0");

/** Empty is no limit, which the API has as 0. */
const limit = z
  .number()
  .int("A limit must be a whole number")
  .min(0, "A limit can't be below 0");

const schema = z.object({
  defaultTemperature: z.number().min(0).max(2),
  defaultMaxTokens: whole,
  ragEnabled: z.boolean(),
  ragTopK: whole,
  ragMinScore: z.number().min(0).max(1),
  maxHistoryMessages: whole,
  maxRepliesPerHour: limit,
  maxRepliesPerChat: limit,
  maxRepliesPerGroup: limit,
  maxRepliesPerDay: limit,
  autoTitleEnabled: z.boolean(),
  team: z.array(z.string()),
  resetWord: z
    .string()
    .trim()
    .max(30, "30 letters at most")
    .refine((word) => word.length !== 1, "Two letters at least"),
  remembers: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

const toValues = (c: TAiGlobalConfigResponse): FormValues => ({
  defaultTemperature: c.defaultTemperature,
  defaultMaxTokens: c.defaultMaxTokens,
  ragEnabled: c.ragEnabled,
  ragTopK: c.ragTopK,
  ragMinScore: c.ragMinScore,
  maxHistoryMessages: c.maxHistoryMessages,
  maxRepliesPerHour: c.maxRepliesPerHour,
  maxRepliesPerChat: c.maxRepliesPerChat,
  maxRepliesPerGroup: c.maxRepliesPerGroup,
  maxRepliesPerDay: c.maxRepliesPerDay,
  autoTitleEnabled: c.autoTitleEnabled,
  team: c.team,
  resetWord: c.resetWord ?? "",
  remembers: c.remembers,
});

const errorMessage = (err: unknown) =>
  (err as { message?: string } | null)?.message || t("Something went wrong");

/** One setting on a line; what went wrong with it stands under the control. */
function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <FormItem className="border-b py-2 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <FormLabel className="font-normal">{label}</FormLabel>
        <div className="flex items-center gap-3">{children}</div>
      </div>
      <FormMessage className="text-right" />
    </FormItem>
  );
}

function NumberRow({
  control,
  name,
  label,
  disabled,
  isLimit,
}: {
  control: Control<FormValues>;
  name:
    | "defaultMaxTokens"
    | "ragTopK"
    | "maxHistoryMessages"
    | "maxRepliesPerHour"
    | "maxRepliesPerChat"
    | "maxRepliesPerGroup"
    | "maxRepliesPerDay";
  label: string;
  disabled?: boolean;
  /** Empty is one of the answers, and means there is none. */
  isLimit?: boolean;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <Row label={label}>
          <FormControl>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              className="h-8 w-20 text-right tabular-nums"
              disabled={disabled}
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              placeholder={isLimit ? t("None|no limit") : undefined}
              value={
                Number.isNaN(field.value) || (isLimit && field.value === 0)
                  ? ""
                  : field.value
              }
              onChange={(e) =>
                field.onChange(
                  e.target.value === ""
                    ? isLimit
                      ? 0
                      : Number.NaN
                    : Number(e.target.value),
                )
              }
            />
          </FormControl>
        </Row>
      )}
    />
  );
}

function SliderRow({
  control,
  name,
  label,
  max,
  step,
  digits,
  disabled,
}: {
  control: Control<FormValues>;
  name: "defaultTemperature" | "ragMinScore";
  label: string;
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
        <Row label={label}>
          <FormControl>
            <Slider
              className="w-36"
              min={0}
              max={max}
              step={step}
              disabled={disabled}
              value={[field.value]}
              onValueChange={(val) => field.onChange(val[0])}
              aria-label={label}
            />
          </FormControl>
          <span className="w-8 text-right text-sm tabular-nums">
            {field.value.toFixed(digits)}
          </span>
        </Row>
      )}
    />
  );
}

/** "@sari" is somebody else on every platform. */
const namedPeople = (text: string) => {
  const name = personKeyOf(text) ? null : usernameOf(text);
  if (!name) return [];
  return NAMED_AT.map((at) => {
    const { label, logo } = PLATFORM_META[CHANNEL_PLATFORM[at]];
    return { value: `${at}:${name}`, label, icon: logo };
  });
};

function DefaultsForm({ data }: { data: TAiGlobalConfigResponse }) {
  const queryClient = useQueryClient();
  const save = useMutation({ mutationFn: updateAiGlobalConfig });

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

  const ragEnabled = useWatch({ control: form.control, name: "ragEnabled" });
  const { data: providers } = useAiProviders();
  const { data: channels } = useChannels();
  const hasGroups = channels?.some(({ answersGroups }) => answersGroups);
  const [isForgetting, setIsForgetting] = useState(false);
  const forget = useForgetEveryone();
  // Claude's models set their own.
  const hasCreativity =
    parseModelRef(providers?.defaultModel ?? "")?.provider !== "anthropic";

  const submit = (values: FormValues) => {
    save.mutate(values, {
      onSuccess: (res) => {
        if (res.content) {
          queryClient.setQueryData(GLOBAL_CONFIG_KEY, res.content);
          form.reset(toValues(res.content));
        } else {
          form.reset(values);
        }
        toast.success(t("Saved"));
      },
      onError: (err) =>
        toast.error(t("Couldn't save the AI settings"), {
          description: errorMessage(err),
        }),
    });
  };

  const onSave = form.handleSubmit(submit);

  return (
    <>
      <Form {...form}>
        <form
          onSubmit={onSave}
          className="relative flex flex-col pb-16"
          noValidate
        >
          <Section
            title={<span className="sr-only">{t("What it looks up")}</span>}
            className="pt-0! md:pt-0!"
          >
            <FormField
              control={form.control}
              name="ragEnabled"
              render={({ field }) => (
                <Row label={t("Look up documents and FAQs")}>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </Row>
              )}
            />
            <NumberRow
              control={form.control}
              name="ragTopK"
              label={t("Passages per question")}
              disabled={!ragEnabled}
            />
            <SliderRow
              control={form.control}
              name="ragMinScore"
              label={t("Closest match only")}
              max={1}
              step={0.05}
              digits={2}
              disabled={!ragEnabled}
            />
          </Section>
          <Section id="replies" title={t("Replies")}>
            {hasCreativity ? (
              <SliderRow
                control={form.control}
                name="defaultTemperature"
                label={t("Creativity")}
                max={2}
                step={0.1}
                digits={1}
              />
            ) : null}
            <NumberRow
              control={form.control}
              name="defaultMaxTokens"
              label={t("Longest reply, in tokens")}
            />
            <NumberRow
              control={form.control}
              name="maxHistoryMessages"
              label={t("Messages it looks back on")}
            />
            <FormField
              control={form.control}
              name="remembers"
              render={({ field }) => (
                <Row label={t("Remembers people")}>
                  {data.remembered > 0 ? (
                    <button
                      type="button"
                      className="tap text-muted-foreground hover:text-foreground text-xs"
                      onClick={() => setIsForgetting(true)}
                    >
                      {tn(
                        data.remembered,
                        "Forget {n} person",
                        "Forget {n} people",
                      )}
                    </button>
                  ) : null}
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </Row>
              )}
            />
            <FormField
              control={form.control}
              name="resetWord"
              render={({ field }) => (
                <Row label={t("Word to start over")}>
                  <FormControl>
                    <Input
                      {...field}
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      placeholder="/rst"
                      className="h-8 w-28 text-right"
                    />
                  </FormControl>
                </Row>
              )}
            />
          </Section>
          <Section id="limits" title={t("Replies, at most")}>
            <NumberRow
              control={form.control}
              name="maxRepliesPerHour"
              label={t("To one customer, an hour")}
              isLimit
            />
            <NumberRow
              control={form.control}
              name="maxRepliesPerChat"
              label={t("To one customer, a day")}
              isLimit
            />
            {hasGroups ? (
              <NumberRow
                control={form.control}
                name="maxRepliesPerGroup"
                label={t("To one group, a day")}
                isLimit
              />
            ) : null}
            <NumberRow
              control={form.control}
              name="maxRepliesPerDay"
              label={t("To everyone, a day")}
              isLimit
            />
          </Section>
          <Section
            id="team"
            title={
              <>
                {tx("Your team<span>No limit for them</span>", {
                  span: (text) => (
                    <span className="text-subtle-foreground ml-2 text-xs font-normal">
                      {text}
                    </span>
                  ),
                })}
              </>
            }
          >
            <FormField
              control={form.control}
              name="team"
              render={({ field }) => (
                <Chips
                  label={t("Number, username or email of someone on your team")}
                  value={field.value}
                  onChange={field.onChange}
                  read={personKeyOf}
                  choices={namedPeople}
                  show={(one) => personLabel(one).text}
                  mark={(one) => {
                    const { at } = personLabel(one);
                    return at ? (
                      <Icon
                        icon={PLATFORM_META[CHANNEL_PLATFORM[at]].logo}
                        className="mr-1 size-3.5 shrink-0"
                        aria-label={PLATFORM_META[CHANNEL_PLATFORM[at]].label}
                      />
                    ) : null;
                  }}
                  wrong={t("Enter a number, a username or an email address")}
                  max={TEAM_MAX}
                  placeholder="+62 812-3456-7890"
                />
              )}
            />
          </Section>

          <SaveBar
            show={isDirty}
            saving={save.isPending}
            onDiscard={() => form.reset(toValues(data))}
          />
        </form>
      </Form>
      <ConfirmDialog
        open={isForgetting}
        onOpenChange={setIsForgetting}
        title={tn(data.remembered, "Forget {n} person?", "Forget {n} people?")}
        description={t(
          "The AI no longer knows what they told it about themselves. This can't be undone.",
        )}
        confirmLabel={t("Forget")}
        confirmVariant="destructive"
        isConfirming={forget.isPending}
        onConfirm={() =>
          forget.mutate(undefined, { onSettled: () => setIsForgetting(false) })
        }
      />
    </>
  );
}

/** What every channel and agent does unless it says otherwise. */
export function Defaults() {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: GLOBAL_CONFIG_KEY,
    queryFn: async () => (await getAiGlobalConfig()).content,
  });
  if (isLoading)
    return (
      <div aria-busy="true">
        {[t("Replies"), t("Knowledge")].map((title) => (
          <Section key={title} title={title} bodyClassName="gap-3">
            {["w-1/3", "w-1/2", "w-2/5"].map((width) => (
              <div key={width} className="flex h-8 items-center">
                <Skeleton className={cn("h-3.5", width)} />
              </div>
            ))}
          </Section>
        ))}
      </div>
    );
  // Shown empty, someone could save the wrong values over the right ones.
  if (!data)
    return (
      <ErrorState
        title={t("Couldn't load the AI settings")}
        onRetry={() => void refetch()}
      />
    );
  return (
    <>
      {isError ? (
        <RefreshFailed
          what={t("the AI settings")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      <DefaultsForm data={data} />
    </>
  );
}
