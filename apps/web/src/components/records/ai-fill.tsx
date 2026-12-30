"use client";

import type { TContactFill, TCrmContact } from "@palaloe/contracts";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useAiOff } from "@/components/onboarding/ai-off-notice";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { t } from "@/i18n";
import { useCompanyActions, useFindCompany } from "@/services/companies";
import { useChangeContact, useFillContact } from "@/services/contacts";
import { useCurrency, useDealActions } from "@/services/deals";
import { useFields } from "@/services/fields";
import { useTaskActions } from "@/services/tasks";
import { useNoteActions } from "@/services/timeline";
import { useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { dueText } from "@/utils/due";
import { money } from "@/utils/format";

/** One thing the AI found, and how it is kept. */
type TFind = {
  key: string;
  label: string;
  text: string;
  keep: () => Promise<unknown>;
};

/** Has the AI read the chat for what nobody wrote down yet. The team picks. */
export function AiFill({
  contact,
  inBar,
}: {
  contact: TCrmContact;
  /** Among others in a page's bar, where a phone has room for its sign alone. */
  inBar?: boolean;
}) {
  const may = useMay();
  const isOff = useAiOff();
  const read = useFillContact();
  const [isOpen, setIsOpen] = useState(false);
  // It says what is in their chat.
  if (isOff || !may("contacts", "edit") || !may("inbox")) return null;
  return (
    <>
      <Button
        variant="brand"
        size="sm"
        title={t("Read the chat for what is not here yet")}
        onClick={() => {
          setIsOpen(true);
          read.mutate(contact.id);
        }}
      >
        <Icon icon="solar:sparkles-linear" aria-hidden />
        <span className={inBar ? "max-md:sr-only" : undefined}>
          {t("Fill in")}
        </span>
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t("From the chat")}</DialogTitle>
          </DialogHeader>
          {read.isPending ? (
            <p
              aria-live="polite"
              className="text-brand-text flex h-24 items-center justify-center gap-2 text-sm"
            >
              <Icon
                icon="solar:sparkles-linear"
                className="size-4 motion-safe:animate-pulse"
                aria-hidden
              />
              {t("Reading…")}
            </p>
          ) : read.data ? (
            <Found
              contact={contact}
              found={read.data}
              onClose={() => setIsOpen(false)}
            />
          ) : (
            <>
              <p className="text-muted-foreground py-6 text-center text-sm">
                {(read.error as TApiError | null)?.message ??
                  t("Nothing new in there")}
              </p>
              <DialogFooter>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsOpen(false)}
                >
                  {t("Close")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Found({
  contact,
  found,
  onClose,
}: {
  contact: TCrmContact;
  found: TContactFill;
  onClose: () => void;
}) {
  const finds = useFinds(contact, found);
  const [left, setLeft] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const picked = finds.filter(({ key }) => !left.includes(key));
  const keep = async () => {
    setIsSaving(true);
    // One after the other: a task belongs to the deal that is made before it.
    for (const { keep } of picked) await keep().catch(() => undefined);
    setIsSaving(false);
    onClose();
  };
  return (
    <>
      <ul className="flex flex-col">
        {finds.map(({ key, label, text }) => (
          <li key={key} className="border-b last:border-b-0">
            <label className="grid cursor-pointer grid-cols-[auto_5rem_minmax(0,1fr)] items-start gap-x-3 py-2.5 text-sm">
              <Checkbox
                checked={!left.includes(key)}
                onChange={(event) =>
                  setLeft(
                    event.target.checked
                      ? left.filter((one) => one !== key)
                      : [...left, key],
                  )
                }
                className="mt-0.5"
              />
              <span className="text-muted-foreground truncate">{label}</span>
              <span className="break-words">{text}</span>
            </label>
          </li>
        ))}
      </ul>
      <DialogFooter>
        <DialogCancel onClick={onClose} disabled={isSaving} />
        <Button
          size="sm"
          isLoading={isSaving}
          disabled={picked.length === 0}
          onClick={() => void keep()}
        >
          {picked.length === finds.length
            ? t("Keep all")
            : t("Keep {n}", { n: picked.length })}
        </Button>
      </DialogFooter>
    </>
  );
}

function useFinds(contact: TCrmContact, found: TContactFill): TFind[] {
  const may = useMay();
  const fields = useFields("contact");
  const currency = useCurrency();
  const change = useChangeContact();
  const { add: addCompany } = useCompanyActions();
  const findCompany = useFindCompany();
  const { add: addDeal } = useDealActions();
  const { add: addTask } = useTaskActions();
  const { add: addNote } = useNoteActions("contact", contact.id);
  const { id } = contact;

  const finds: TFind[] = [];
  const { name, email, company, deal, note } = found;
  if (name)
    finds.push({
      key: "name",
      label: t("Name"),
      text: name,
      keep: () => change.mutateAsync({ id, name }),
    });
  if (email)
    finds.push({
      key: "email",
      label: "Email",
      text: email,
      keep: () => change.mutateAsync({ id, email }),
    });
  if (company)
    finds.push({
      key: "company",
      label: t("Company"),
      text: company,
      keep: async () => {
        const known =
          (await findCompany(company)) ??
          (await addCompany.mutateAsync({ name: company }));
        await change.mutateAsync({ id, companyId: known.id });
      },
    });
  for (const { id: fieldId, value } of found.fields) {
    const field = fields.find((one) => one.id === fieldId);
    if (!field) continue;
    finds.push({
      key: fieldId,
      label: field.name,
      text:
        value === true ? t("Yes") : value === false ? t("No") : String(value),
      keep: () => change.mutateAsync({ id, fields: { [fieldId]: value } }),
    });
  }
  if (deal && may("deals", "edit"))
    finds.push({
      key: "deal",
      label: t("Deal"),
      text: [deal.name, deal.amount && money(deal.amount, currency)]
        .filter(Boolean)
        .join(" · "),
      keep: () => addDeal.mutateAsync({ ...deal, contactId: id }),
    });
  if (may("tasks", "edit"))
    for (const task of found.tasks)
      finds.push({
        key: `task-${task.title}`,
        label: t("Task"),
        text: [task.title, dueText(task)].filter(Boolean).join(" · "),
        keep: () => addTask.mutateAsync({ ...task, contactId: id }),
      });
  if (note)
    finds.push({
      key: "note",
      label: t("Note"),
      text: note,
      keep: () => addNote.mutateAsync({ text: note }),
    });
  return finds;
}
