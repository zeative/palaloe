"use client";

import {
  MCP_TOOLS_MAX,
  TOOL_NAME_MAX,
  TOOL_WHEN_MAX,
  type TMcpServer,
  type TMcpServerRequest,
  type TMcpTool,
  isHarmless,
} from "@palaloe/contracts";
import { useState } from "react";
import { Field } from "@/components/field";
import { OutLink } from "@/components/out-link";
import { DOCS, ServiceFields, type TTypedKey } from "@/components/service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { inWords, t } from "@/i18n";
import { useChannels } from "@/services/channels";
import { useLookMcp, useMcpServerActions } from "@/services/mcp-servers";
import { cn } from "@/utils/classname";

/** Where it is, and then which of what is there the AI may use. */
export function McpEditor({
  server,
  onClose,
}: {
  server?: TMcpServer;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(server?.url ?? "");
  const [key, setKey] = useState<TTypedKey>(undefined);
  const [name, setName] = useState(server?.name ?? "");
  const [when, setWhen] = useState(server?.when ?? "");
  const [tools, setTools] = useState<TMcpTool[] | null>(server?.tools ?? null);
  const [on, setOn] = useState<ReadonlySet<string>>(new Set(server?.on));
  const [inGroups, setInGroups] = useState(server?.inGroups ?? false);
  const [tellsWho, setTellsWho] = useState(server?.tellsWho ?? false);
  const [isTouched, setIsTouched] = useState(false);
  const look = useLookMcp();
  const { save } = useMcpServerActions();
  const { data: channels } = useChannels();
  const hasGroups =
    server?.inGroups || channels?.some(({ answersGroups }) => answersGroups);

  const target = {
    ...(server ? { id: server.id } : {}),
    url: url.trim(),
    ...(key === undefined ? {} : { key }),
  };
  const connect = () =>
    look.mutate(target, {
      onSuccess: ({ name: said, tools: found }) => {
        setTools(found);
        // One it had before stays as it was; what is new starts out if it is harmless.
        const known = new Set(server?.tools.map((tool) => tool.name));
        setOn(
          new Set(
            found
              .filter((tool) =>
                known.has(tool.name) ? on.has(tool.name) : isHarmless(tool),
              )
              .slice(0, MCP_TOOLS_MAX)
              .map((tool) => tool.name),
          ),
        );
        if (!name.trim()) setName(said || new URL(withHttps(url)).host);
      },
    });
  const request: TMcpServerRequest = {
    name: name.trim(),
    when: when.trim(),
    url: target.url,
    ...(key === undefined ? {} : { key }),
    tools: [...on],
    inGroups,
    tellsWho,
    isOn: server?.isOn ?? true,
  };
  const flip = (tool: string, next: boolean) =>
    setOn((now) => {
      const all = new Set(now);
      if (next) all.add(tool);
      else all.delete(tool);
      return all;
    });
  const errors = [...(save.error?.errors ?? []), ...(look.error?.errors ?? [])];
  const problem = (field: string) =>
    errors.find((one) => one.field === field)?.message;
  const isFull = on.size >= MCP_TOOLS_MAX;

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
            {server?.name ?? t("MCP server")}
          </SheetTitle>
          <OutLink href={`${DOCS}/custom-logic.md#mcp-servers`}>
            {t("Guide")}
          </OutLink>
        </header>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onChange={() => setIsTouched(true)}
          onSubmit={(event) => {
            event.preventDefault();
            if (!tools) return connect();
            save.mutate(
              { id: server?.id, server: request },
              { onSuccess: onClose },
            );
          }}
        >
          <div className="custom-scrollbar flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
            <ServiceFields
              id="mcp"
              isSigned={false}
              url={url}
              onUrl={(next) => {
                setUrl(next);
                // What is at another address is not known yet.
                if (!server) setTools(null);
              }}
              typedKey={key}
              onKey={setKey}
              hasKey={server?.hasKey ?? false}
              errors={errors}
              autoFocus={!server}
            />
            {tools ? (
              <>
                <Field id="mcp-name" label={t("Name")} error={problem("name")}>
                  <Input
                    id="mcp-name"
                    value={name}
                    maxLength={TOOL_NAME_MAX}
                    autoComplete="off"
                    onChange={(event) => setName(event.target.value)}
                  />
                </Field>
                <Field
                  id="mcp-when"
                  label={t("When the AI uses it")}
                  optional
                  counter={{ value: when.length, max: TOOL_WHEN_MAX }}
                >
                  <Textarea
                    id="mcp-when"
                    value={when}
                    rows={2}
                    placeholder={t("Someone asks where their parcel is")}
                    onChange={(event) => setWhen(event.target.value)}
                  />
                </Field>
                <section className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium">
                    {t("Tools")}
                    <span className="text-subtle-foreground ml-1.5 font-normal tabular-nums">
                      {t("{on} of {all}", {
                        on: on.size,
                        all: tools.length,
                      })}
                    </span>
                  </h3>
                  <ul className="rounded-xl border">
                    {tools.map((tool) => (
                      <Tool
                        key={tool.name}
                        tool={tool}
                        isOn={on.has(tool.name)}
                        isShut={isFull && !on.has(tool.name)}
                        onFlip={(next) => flip(tool.name, next)}
                      />
                    ))}
                  </ul>
                </section>
                <div className="flex flex-col gap-3">
                  <Choice
                    label={t("Tell it who is writing")}
                    hint={t("Name, number, stage and tags")}
                    checked={tellsWho}
                    onChange={setTellsWho}
                  />
                  {hasGroups ? (
                    <Choice
                      label={t("In groups too")}
                      hint={t("Everyone there reads the answer")}
                      checked={inGroups}
                      onChange={setInGroups}
                    />
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
          <footer className="flex shrink-0 items-center gap-3 border-t px-5 py-3 max-md:flex-col max-md:items-stretch max-md:gap-2">
            <p
              role="alert"
              className="text-destructive min-w-0 flex-1 text-xs text-pretty max-md:empty:hidden"
            >
              {errors.length > 0
                ? null
                : (look.error?.message ?? save.error?.message)}
            </p>
            {server ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="max-md:h-11"
                isLoading={look.isPending}
                disabled={!url.trim()}
                onClick={connect}
              >
                {t("Look again")}
              </Button>
            ) : null}
            <Button
              type="submit"
              size="sm"
              className="max-md:h-11"
              isLoading={tools ? save.isPending : look.isPending}
              disabled={!url.trim() || (tools !== null && !name.trim())}
            >
              {tools ? t("Save") : t("Connect")}
            </Button>
          </footer>
        </form>
      </SheetContent>
    </Sheet>
  );
}

const withHttps = (url: string) =>
  /^[a-z][a-z0-9+.-]*:\/\//i.test(url.trim())
    ? url.trim()
    : `https://${url.trim()}`;

const EFFECT = inWords((): Record<NonNullable<TMcpTool["effect"]>, string> => ({
  reads: t("looks up"),
  adds: t("adds"),
  changes: t("changes"),
}));

function Tool({
  tool: { title, about, effect },
  isOn,
  isShut,
  onFlip,
}: {
  tool: TMcpTool;
  isOn: boolean;
  /** As many are on as there can be. */
  isShut: boolean;
  onFlip: (next: boolean) => void;
}) {
  return (
    <li className="flex min-h-12 items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate">{title}</span>
          <span
            className={cn(
              "shrink-0 rounded border px-1 text-[0.6875rem] leading-4",
              effect === "reads" || effect === "adds"
                ? "text-subtle-foreground"
                : "text-foreground border-input",
            )}
          >
            {effect ? EFFECT()[effect] : t("doesn't say")}
          </span>
        </span>
        {about ? (
          <span
            title={about}
            className="text-subtle-foreground truncate text-xs"
          >
            {about}
          </span>
        ) : null}
      </span>
      <Switch
        aria-label={title}
        checked={isOn}
        disabled={isShut}
        onCheckedChange={onFlip}
      />
    </li>
  );
}

function Choice({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex min-h-8 items-center justify-between gap-4 text-sm">
      <span>
        {label}
        <span className="text-subtle-foreground block text-xs">{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
