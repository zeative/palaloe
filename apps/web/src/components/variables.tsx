"use client";

import {
  OWN_VARIABLES_MAX,
  OWN_VARIABLE_TEXT_MAX,
  type TOwnVariable,
  type TVariable,
  variableName,
} from "@palaloe/contracts";
import { useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { inWords, language, said, t } from "@/i18n";
import { useAllFields } from "@/services/fields";
import { useOwnVariables, useSaveVariables } from "@/services/variables";
import { useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";

const GROUPS = inWords((): { name: string; ones: [TVariable, string][] }[] => [
  {
    name: t("Customer"),
    ones: [
      ["name", t("First name")],
      ["full_name", t("Full name")],
      ["phone", t("WhatsApp number")],
      ["email", "Email"],
      ["username", t("Username")],
      ["company", t("Company")],
      ["stage", t("Stage")],
      ["owner", t("Owner")],
    ],
  },
  {
    name: t("Deal"),
    ones: [
      ["deal", t("Deal name")],
      ["deal_amount", t("Amount")],
      ["deal_stage", t("Deal stage")],
    ],
  },
  {
    name: t("Right now"),
    ones: [
      ["greeting", t("Good morning, afternoon…")],
      ["date", t("Date")],
      ["day", t("Day")],
      ["time", t("Time")],
    ],
  },
  {
    name: t("Us"),
    ones: [
      ["me", t("Your name")],
      ["shop", t("Shop name")],
      ["account", t("Account")],
    ],
  },
]);

/** Puts one in a text, where the caret is. */
export function VariableMenu({
  field,
  value,
  onChange,
  disabled,
}: {
  field: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  value: string;
  onChange: (text: string) => void;
  disabled?: boolean;
}) {
  const { data: own = [] } = useOwnVariables();
  const { data: fields = [] } = useAllFields();
  const mayEdit = useMay()("snippets", "edit");
  const [isEditing, setIsEditing] = useState(false);
  const insert = (name: string) => {
    const el = field.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? start;
    const slot = `{${name}}`;
    onChange(value.slice(0, start) + slot + value.slice(end));
    // Once the menu has given the focus back.
    setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(start + slot.length, start + slot.length);
    }, 50);
  };
  const item = (name: string, label: string) => (
    <DropdownMenuItem key={name} onSelect={() => insert(name)}>
      <span className="truncate">{label}</span>
      <span className="text-subtle-foreground ml-auto pl-3 text-xs">
        {`{${name}}`}
      </span>
    </DropdownMenuItem>
  );
  const others = fields.filter(({ subject }) => subject !== "company");
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="w-fit"
            disabled={disabled}
          >
            <Icon icon="solar:code-linear" aria-hidden />
            {t("Variable")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="custom-scrollbar max-h-80 w-72 overflow-y-auto"
        >
          {own.length > 0 || mayEdit ? (
            <>
              <DropdownMenuLabel>{t("Your own")}</DropdownMenuLabel>
              {own.map(({ name }) => item(name, name))}
              {mayEdit ? (
                <DropdownMenuItem onSelect={() => setIsEditing(true)}>
                  <Icon
                    icon={
                      own.length > 0 ? "solar:pen-linear" : "solar:add-linear"
                    }
                    className="size-4"
                    aria-hidden
                  />
                  {own.length > 0 ? t("Edit") : t("Add")}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
            </>
          ) : null}
          {GROUPS().map(({ name, ones }) => (
            <div key={name}>
              <DropdownMenuLabel>{name}</DropdownMenuLabel>
              {ones.map(([one, label]) =>
                item(variableName(one, language()), label),
              )}
            </div>
          ))}
          {others.length > 0 ? (
            <>
              <DropdownMenuLabel>{t("Fields")}</DropdownMenuLabel>
              {others.map(({ id, name }) => (
                <span key={id}>{item(name.toLowerCase(), name)}</span>
              ))}
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {isEditing ? (
        <VariablesDialog onClose={() => setIsEditing(false)} />
      ) : null}
    </>
  );
}

/** The words the shop wrote down itself, all in one list. */
export function VariablesDialog({ onClose }: { onClose: () => void }) {
  const { data } = useOwnVariables();
  const save = useSaveVariables();
  const [draft, setDraft] = useState<TOwnVariable[] | null>(null);
  const empty = { name: "", text: "" };
  const rows = draft ?? (data?.length ? data : [empty]);
  const error = save.error as unknown as TApiError | null;
  const wrongAt = (i: number, key: keyof TOwnVariable) =>
    error?.errors.find(({ field }) => field === ["variables", i, key].join("."))
      ?.message;
  const change = (i: number, part: Partial<TOwnVariable>) => {
    save.reset();
    setDraft(rows.map((one, at) => (at === i ? { ...one, ...part } : one)));
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("Your variables")}</DialogTitle>
        </DialogHeader>
        <form
          id="variables"
          noValidate
          className="custom-scrollbar -mx-1 flex max-h-[60vh] flex-col gap-3 overflow-y-auto px-1 py-0.5"
          onSubmit={(event) => {
            // It may stand in another form.
            event.stopPropagation();
            event.preventDefault();
            save.mutate(
              {
                variables: rows.filter(
                  ({ name, text }) => name.trim() || text.trim(),
                ),
              },
              {
                onSuccess: () => {
                  toast.success(t("Saved"));
                  onClose();
                },
              },
            );
          }}
        >
          {rows.map((one, i) => {
            const wrong = wrongAt(i, "name") ?? wrongAt(i, "text");
            return (
              <div key={i} className="flex flex-col gap-1">
                <div className="flex items-start gap-1.5">
                  <Input
                    value={one.name}
                    maxLength={40}
                    aria-label={t("Name")}
                    aria-invalid={!!wrongAt(i, "name")}
                    placeholder={t("bank account|a variable of the shop")}
                    onChange={(event) =>
                      change(i, {
                        name: event.target.value.replace(/[{}|]/g, ""),
                      })
                    }
                    className="w-36 shrink-0"
                  />
                  <Textarea
                    rows={1}
                    value={one.text}
                    maxLength={OWN_VARIABLE_TEXT_MAX}
                    aria-label={t("Text")}
                    aria-invalid={!!wrongAt(i, "text")}
                    placeholder={t("BCA 1234567890")}
                    onChange={(event) =>
                      change(i, { text: event.target.value })
                    }
                    className="touch:min-h-11 min-h-9 flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-subtle-foreground shrink-0"
                    aria-label={t("Remove {name}", { name: one.name })}
                    onClick={() => {
                      save.reset();
                      setDraft(rows.filter((_, at) => at !== i));
                    }}
                  >
                    <Icon icon="solar:close-linear" className="size-3.5" />
                  </Button>
                </div>
                {wrong ? (
                  <p role="alert" className="text-destructive text-xs">
                    {said(wrong)}
                  </p>
                ) : null}
              </div>
            );
          })}
          {rows.length < OWN_VARIABLES_MAX ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground -ml-2 w-fit"
              onClick={() => setDraft([...rows, empty])}
            >
              <Icon icon="solar:add-linear" aria-hidden />
              {t("Variable")}
            </Button>
          ) : null}
        </form>
        <DialogFooter>
          <DialogCancel onClick={onClose} disabled={save.isPending} />
          <Button
            type="submit"
            form="variables"
            size="sm"
            isLoading={save.isPending}
          >
            {t("Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A text with its variables told apart from the words around them. */
export const WithVariables = ({ text }: { text: string }) =>
  text.split(/((?<!\{)\{[^{}\n]{1,260}\}(?!\}))/g).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <span
        key={i}
        className="bg-brand-soft text-brand-text rounded [box-decoration-break:clone] px-1"
      >
        {part.slice(1, -1).split("|")[0]}
      </span>
    ),
  );
