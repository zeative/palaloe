"use client";

import type { TTask } from "@palaloe/contracts";
import Link from "next/link";
import { useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";
import { useTaskActions, useTasks } from "@/services/tasks";
import { useAuth, useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { NO_DUE, type TDue } from "@/utils/due";
import { DuePicker } from "./due";
import { PersonPicker } from "./person-picker";

/** One thing to do: tick it off, or change any part of it where it stands. */
export function TaskRow({
  task,
  /** On the page of whom it is for, there is no need to say so. */
  bare,
  underDay,
  className,
}: {
  task: TTask;
  bare?: boolean;
  /** It is listed under the day it is due. */
  underDay?: boolean;
  className?: string;
}) {
  const { change, remove } = useTaskActions();
  const canEdit = useMay()("tasks", "edit");
  const [draft, setDraft] = useState<string | null>(null);
  const isDone = task.doneAt !== null;
  const about = task.deal
    ? { href: `/deals/${task.deal.id}`, name: task.deal.name }
    : task.contact
      ? { href: `/contacts/${task.contact.id}`, name: task.contact.name }
      : null;
  const keep = () => {
    const title = draft?.trim();
    if (title && title !== task.title) change.mutate({ id: task.id, title });
    setDraft(null);
  };
  const due = (
    <DuePicker
      value={task}
      underDay={underDay}
      disabled={!canEdit || isDone}
      onChange={(next) => change.mutate({ id: task.id, ...next })}
      className={cn(
        bare
          ? "touch:h-8 -ml-1.5 h-6 px-1.5"
          : (!task.dueAt || (underDay && task.isAllDay)) &&
              "touch:opacity-100 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 data-[state=open]:opacity-100",
      )}
    />
  );
  const menu = canEdit ? (
    <span className="touch:opacity-100 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-data-[state=open]:opacity-100">
      <RowMenu label={t("Actions for {name}", { name: task.title })}>
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onSelect={() => remove.mutate(task)}
        >
          <Icon
            icon="solar:trash-bin-minimalistic-linear"
            className="size-4"
            aria-hidden
          />
          {t("Delete")}
        </DropdownMenuItem>
      </RowMenu>
    </span>
  ) : null;
  return (
    <li
      className={cn(
        "group/row hover:bg-accent/50 focus-within:bg-accent/50 -mx-2 flex items-start gap-1 rounded-lg px-2 transition-colors",
        className,
      )}
    >
      <label className="touch:size-10 -ml-1.5 grid size-8 shrink-0 cursor-pointer place-items-center">
        <Checkbox
          aria-label={t("Done: {name}", { name: task.title })}
          checked={isDone}
          disabled={!canEdit}
          onChange={(event) =>
            change.mutate({ id: task.id, isDone: event.target.checked })
          }
          className="touch:size-5.5 rounded-full!"
        />
      </label>
      <span className="touch:py-2 flex min-w-0 flex-1 flex-col py-1.5">
        <span className="flex min-w-0 items-start gap-1.5">
          <textarea
            value={draft ?? task.title}
            readOnly={!canEdit}
            rows={1}
            maxLength={200}
            aria-label={t("What to do")}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={keep}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
              if (event.key === "Escape") {
                event.stopPropagation();
                setDraft(null);
              }
            }}
            className={cn(
              "touch:text-base field-sizing-content min-w-0 flex-1 resize-none bg-transparent text-sm leading-5 outline-none",
              isDone && "text-subtle-foreground line-through",
            )}
          />
          {task.isAutomatic ? (
            <Icon
              icon="solar:sparkles-linear"
              className="text-brand-text mt-0.75 size-3.5 shrink-0"
              aria-label={t("Nobody on the team made it")}
            />
          ) : null}
        </span>
        {bare ? (
          due
        ) : about ? (
          <Link
            href={about.href}
            prefetch={false}
            className="text-muted-foreground hover:text-foreground w-fit max-w-full truncate text-xs hover:underline"
          >
            {about.name}
          </Link>
        ) : null}
      </span>
      {bare ? null : <span className="touch:mt-0 mt-0.5 flex">{due}</span>}
      <span
        className={cn(
          "touch:mt-0 mt-0.5 flex items-center",
          bare && "-mr-1 flex-col",
        )}
      >
        <PersonPicker
          compact
          label={t("Whose it is")}
          value={task.assignedTo}
          disabled={!canEdit || isDone}
          onChange={(assignedTo) => change.mutate({ id: task.id, assignedTo })}
        />
        {menu}
      </span>
    </li>
  );
}

/** Writes one down: what, when, and for whom. */
export function AddTask({
  about,
  autoFocus,
  onAdded,
  className,
}: {
  about?: { contactId?: string; dealId?: string };
  autoFocus?: boolean;
  onAdded?: () => void;
  className?: string;
}) {
  const { user } = useAuth();
  const { add } = useTaskActions();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState<TDue>(NO_DUE);
  const [who, setWho] = useState<string | null>(user.id);
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      className={cn("flex items-center gap-1", className)}
      onSubmit={(event) => {
        event.preventDefault();
        const text = title.trim();
        if (!text || add.isPending) return;
        add.mutate(
          { title: text, ...due, assignedTo: who, ...about },
          {
            onSuccess: () => {
              setTitle("");
              setDue(NO_DUE);
              input.current?.focus();
              onAdded?.();
            },
          },
        );
      }}
    >
      <Icon
        icon="solar:add-linear"
        className="text-subtle-foreground touch:mx-1.5 mr-1.5 size-4 shrink-0"
        aria-hidden
      />
      <input
        ref={input}
        value={title}
        maxLength={200}
        autoFocus={autoFocus}
        aria-label={t("Add a task")}
        placeholder={t("Add a task")}
        onChange={(event) => setTitle(event.target.value)}
        className="placeholder:text-subtle-foreground touch:h-11 touch:text-base h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
      />
      {title.trim() ? (
        <>
          <DuePicker value={due} onChange={setDue} />
          <PersonPicker
            compact
            label={t("Whose it is")}
            value={who}
            onChange={setWho}
          />
          <button
            type="submit"
            disabled={add.isPending}
            className="bg-primary text-primary-foreground touch:h-9 h-7 rounded-md px-2.5 text-xs font-medium disabled:opacity-50"
          >
            {t("Add")}
          </button>
        </>
      ) : null}
    </form>
  );
}

/** What is still to be done for someone or a deal, and a line for the next. */
export function TasksOf({
  contactId,
  dealId,
}: {
  contactId?: string;
  dealId?: string;
}) {
  const canEdit = useMay()("tasks", "edit");
  const { data: tasks = [] } = useTasks(dealId ? { dealId } : { contactId });
  return (
    <div className="flex flex-col">
      {tasks.length > 0 ? (
        <ul className="flex flex-col">
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} bare />
          ))}
        </ul>
      ) : null}
      {canEdit ? <AddTask about={{ contactId, dealId }} /> : null}
    </div>
  );
}
