"use client";

import {
  TOOL_INPUTS_MAX,
  TOOL_NAME_MAX,
  TOOL_WHEN_MAX,
  type TFieldKind,
  type TOwnTool,
  type TOwnToolRequest,
  toolKeyOf,
} from "@palaloe/contracts";
import { useState } from "react";
import { Field } from "@/components/field";
import { KindMenu, KindOptions } from "@/components/field-kind";
import { Icon } from "@/components/icon";
import {
  DOCS,
  ServiceFields,
  type TTypedKey,
  Tried,
} from "@/components/service";
import { OutLink } from "@/components/out-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { t, tx } from "@/i18n";
import { useChannels } from "@/services/channels";
import { Textarea } from "@/components/ui/textarea";
import { useOwnToolActions, useTryTool } from "@/services/own-tools";
import { cn } from "@/utils/classname";

type TInput = {
  /** Its place in the list, whatever it is called. */
  at: number;
  name: string;
  kind: TFieldKind;
  options: string[];
  about: string;
  isRequired: boolean;
};
let count = 0;
const fresh = (input: Partial<TInput> = {}): TInput => ({
  name: "",
  kind: "text",
  options: [],
  about: "",
  isRequired: true,
  ...input,
  at: ++count,
});

/** What it is called, when it is used, whom it asks and with what. */
export function ToolEditor({
  tool,
  draft,
  onClose,
}: {
  tool?: TOwnTool;
  draft?: Pick<TOwnToolRequest, "name" | "when" | "inputs" | "isAction">;
  onClose: () => void;
}) {
  const from = tool ?? draft;
  const [name, setName] = useState(from?.name ?? "");
  const [when, setWhen] = useState(from?.when ?? "");
  const [url, setUrl] = useState(tool?.url ?? "");
  const [key, setKey] = useState<TTypedKey>(undefined);
  const [inputs, setInputs] = useState(() => (from?.inputs ?? []).map(fresh));
  const [isAction, setIsAction] = useState(from?.isAction ?? false);
  const [inGroups, setInGroups] = useState(tool?.inGroups ?? false);
  const [isTouched, setIsTouched] = useState(false);
  const { save } = useOwnToolActions();
  const attempt = useTryTool();
  const { data: channels } = useChannels();
  const hasGroups =
    tool?.inGroups || channels?.some(({ answersGroups }) => answersGroups);

  const request: TOwnToolRequest = {
    name: name.trim(),
    when: when.trim(),
    url: url.trim(),
    ...(key === undefined ? {} : { key }),
    inputs: inputs.map(({ at: _, ...input }) => ({
      ...input,
      options: input.kind === "choice" ? input.options : [],
    })),
    isAction,
    inGroups,
    isOn: tool?.isOn ?? true,
  };
  const isWhole =
    toolKeyOf(name) !== "" &&
    when.trim() !== "" &&
    url.trim() !== "" &&
    inputs.every(
      (input) =>
        toolKeyOf(input.name) !== "" &&
        (input.kind !== "choice" || input.options.length > 0),
    );
  const change = (at: number, next: Partial<TInput>) =>
    setInputs((all) =>
      all.map((one) => (one.at === at ? { ...one, ...next } : one)),
    );
  const errors = save.error?.errors ?? [];
  const named = errors.find(({ field }) => field === "name")?.message;

  return (
    <Sheet open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <SheetContent
        tall
        aria-describedby={undefined}
        // A slip outside must not cost what was filled in.
        onInteractOutside={(event) => isTouched && event.preventDefault()}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-lg"
      >
        <header className="flex h-12 shrink-0 items-center gap-4 border-b pr-14 pl-5 max-md:h-14">
          <SheetTitle className="flex-1 text-sm">
            {tool ? tool.name : t("New tool")}
          </SheetTitle>
          <OutLink href={`${DOCS}/custom-logic.md#tools-for-the-ai`}>
            {t("Guide")}
          </OutLink>
        </header>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onChange={() => setIsTouched(true)}
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(
              { id: tool?.id, tool: request },
              { onSuccess: onClose },
            );
          }}
        >
          <div className="custom-scrollbar flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
            <Field id="tool-name" label={t("Name")} error={named}>
              <Input
                id="tool-name"
                value={name}
                maxLength={TOOL_NAME_MAX}
                autoComplete="off"
                autoFocus={!tool}
                placeholder={t("Check membership")}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field
              id="tool-when"
              label={t("When the AI uses it")}
              counter={{ value: when.length, max: TOOL_WHEN_MAX }}
            >
              <Textarea
                id="tool-when"
                value={when}
                rows={2}
                placeholder={t("The customer asks whether they are a member")}
                onChange={(event) => setWhen(event.target.value)}
              />
            </Field>
            <ServiceFields
              id="tool"
              url={url}
              onUrl={setUrl}
              typedKey={key}
              onKey={setKey}
              hasKey={tool?.hasKey ?? false}
              errors={errors}
            />

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">
                {t("What it asks for first")}
              </h3>
              {inputs.map((input) => (
                <InputRow
                  key={input.at}
                  input={input}
                  onChange={(next) => change(input.at, next)}
                  onRemove={() =>
                    setInputs((all) => all.filter(({ at }) => at !== input.at))
                  }
                />
              ))}
              {inputs.length < TOOL_INPUTS_MAX ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground -ml-2 w-fit"
                  onClick={() => setInputs((all) => [...all, fresh()])}
                >
                  <Icon icon="solar:add-linear" aria-hidden />
                  {t("Something to ask")}
                </Button>
              ) : null}
            </section>

            <label className="flex min-h-8 items-center justify-between gap-4 text-sm">
              <span>
                {tx(
                  "It changes something there<hint>Not used for a draft</hint>",
                  {
                    hint: (text) => (
                      <span className="text-subtle-foreground block text-xs">
                        {text}
                      </span>
                    ),
                  },
                )}
              </span>
              <Switch checked={isAction} onCheckedChange={setIsAction} />
            </label>
            {hasGroups ? (
              <label className="flex min-h-8 items-center justify-between gap-4 text-sm">
                <span>
                  {tx(
                    "In groups too<hint>Everyone there reads the answer</hint>",
                    {
                      hint: (text) => (
                        <span className="text-subtle-foreground block text-xs">
                          {text}
                        </span>
                      ),
                    },
                  )}
                </span>
                <Switch checked={inGroups} onCheckedChange={setInGroups} />
              </label>
            ) : null}

            <TryOut
              inputs={inputs}
              isReady={isWhole}
              isTrying={attempt.isPending}
              onTry={(values, phone) =>
                attempt.mutate({
                  id: tool?.id,
                  tool: request,
                  arguments: values,
                  ...(phone ? { phone } : {}),
                })
              }
            >
              {attempt.error ? (
                <p role="alert" className="text-destructive text-xs">
                  {attempt.error.message}
                </p>
              ) : attempt.data && !attempt.isPending ? (
                <Tried result={attempt.data} />
              ) : null}
            </TryOut>
          </div>
          <footer className="flex shrink-0 items-center gap-3 border-t px-5 py-3 max-md:flex-col max-md:items-stretch max-md:gap-2">
            <p
              role="alert"
              className="text-destructive min-w-0 flex-1 text-xs text-pretty max-md:empty:hidden"
            >
              {named || errors.some(({ field }) => field === "url")
                ? null
                : save.error?.message}
            </p>
            <Button
              type="submit"
              size="sm"
              className="max-md:h-11"
              isLoading={save.isPending}
              disabled={!isWhole}
            >
              {t("Save")}
            </Button>
          </footer>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** One thing to find out: what, what kind of thing, and what one looks like. */
function InputRow({
  input,
  onChange,
  onRemove,
}: {
  input: TInput;
  onChange: (next: Partial<TInput>) => void;
  onRemove: () => void;
}) {
  const { name, kind, options, about, isRequired } = input;
  return (
    <div className="flex flex-col rounded-xl border">
      <div className="flex items-center gap-1 pr-1.5 pl-3">
        <input
          value={name}
          maxLength={40}
          aria-label={t("Name")}
          placeholder={t("Member number")}
          onChange={(event) => onChange({ name: event.target.value })}
          className="placeholder:text-subtle-foreground touch:h-11 touch:text-base h-10 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none"
        />
        {kind === "choice" ? (
          <KindOptions
            name={name || "it"}
            value={options}
            onChange={(next) => onChange({ options: next })}
            isNew={options.length === 0}
          />
        ) : null}
        <KindMenu value={kind} onChange={(next) => onChange({ kind: next })} />
        <button
          type="button"
          aria-pressed={isRequired}
          onClick={() => onChange({ isRequired: !isRequired })}
          className={cn(
            "tap hover:bg-accent focus-visible:ring-ring/50 rounded-md border px-1.5 text-xs leading-5 focus-visible:ring-2 focus-visible:outline-none",
            !isRequired && "text-muted-foreground",
          )}
        >
          {isRequired ? t("needed") : t("optional")}
        </button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={name ? t("Remove {name}", { name }) : t("Remove")}
          onClick={onRemove}
          className="text-subtle-foreground"
        >
          <Icon icon="solar:close-linear" aria-hidden />
        </Button>
      </div>
      <input
        value={about}
        maxLength={200}
        aria-label={t("What one looks like")}
        placeholder={t("Like A-102")}
        onChange={(event) => onChange({ about: event.target.value })}
        className="placeholder:text-subtle-foreground text-muted-foreground touch:h-11 touch:text-base h-8 border-t bg-transparent px-3 text-xs outline-none"
      />
    </div>
  );
}

/** Asks it once, as a customer with this number would have it asked. */
function TryOut({
  inputs,
  isReady,
  isTrying,
  onTry,
  children,
}: {
  inputs: TInput[];
  isReady: boolean;
  isTrying: boolean;
  onTry: (values: Record<string, string>, phone: string) => void;
  children: React.ReactNode;
}) {
  const [values, setValues] = useState<Record<number, string>>({});
  const [phone, setPhone] = useState("");
  const line = (
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    placeholder?: string,
  ) => (
    <label
      key={id}
      className="flex items-center gap-3 border-b px-3 text-sm last:border-b-0"
    >
      <span className="text-muted-foreground w-32 shrink-0 truncate">
        {label}
      </span>
      <input
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        className="placeholder:text-subtle-foreground touch:h-11 touch:text-base h-9 min-w-0 flex-1 bg-transparent outline-none"
      />
    </label>
  );
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{t("Try it")}</h3>
      <div className="rounded-xl border">
        {line(
          "phone",
          t("Customer's number"),
          phone,
          setPhone,
          "+62 812-3456-7890",
        )}
        {inputs
          .filter(({ name }) => toolKeyOf(name))
          .map(({ at, name, about }) =>
            line(
              String(at),
              name,
              values[at] ?? "",
              (value) => setValues((now) => ({ ...now, [at]: value })),
              about,
            ),
          )}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        disabled={!isReady}
        isLoading={isTrying}
        onClick={() =>
          onTry(
            Object.fromEntries(
              inputs.flatMap(({ at, name }) =>
                values[at]?.trim()
                  ? [[toolKeyOf(name), values[at].trim()]]
                  : [],
              ),
            ),
            phone.trim(),
          )
        }
      >
        {t("Send")}
      </Button>
      {children}
    </section>
  );
}
