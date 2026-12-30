"use client";

import type {
  TCrmPlatform,
  TDoer,
  TNote,
  TStageThen,
  TTimelineEntry,
} from "@palaloe/contracts";
import { NOTE_MAX } from "@palaloe/contracts";
import Link from "next/link";
import { useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { useTeam } from "@/components/inbox/handler";
import { Dot, TagBadge } from "@/components/labels";
import { RowMenu } from "@/components/list";
import { NoteFiles, useNoteFiles } from "@/components/records/note-files";
import { SnippetAttachments } from "@/components/snippets/snippet-attachments";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import { inWords, t, tn, tx } from "@/i18n";
import type { TSubject } from "@/services/records";
import { useNoteActions, useTimeline } from "@/services/timeline";
import { useAuth, useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { formatClock, formatDayName, formatExact } from "@/utils/format";
import { Amount } from "./deals";
import { AddTask } from "./tasks";

/**
 * Everything that happened with someone, a company or a deal, and a place to write
 * down what comes to mind.
 */
export function Timeline({
  subject,
  id,
  /** On whom a task that is made here is. */
  about,
}: {
  subject: TSubject;
  id: string;
  about?: { contactId?: string; dealId?: string };
}) {
  const may = useMay();
  const canWrite =
    may(subject === "deal" ? "deals" : "contacts", "edit") ||
    (subject === "contact" && may("inbox", "edit"));
  const { data, isLoading, isError, refetch, ...more } = useTimeline(
    subject,
    id,
  );
  const entries = data?.pages.flatMap((page) => page.entries) ?? [];
  const days = Map.groupBy(entries, ({ at }) => formatDayName(at));

  return (
    <div className="flex flex-col gap-6">
      {canWrite ? (
        <Write
          subject={subject}
          id={id}
          about={about && may("tasks", "edit") ? about : undefined}
        />
      ) : null}
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load what happened")}
          onRetry={() => void refetch()}
        />
      ) : isLoading ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          {["w-2/3", "w-1/2", "w-3/4", "w-2/5"].map((width) => (
            <Skeleton key={width} className={cn("h-4", width)} />
          ))}
        </div>
      ) : (
        [...days].map(([day, all]) => (
          <section key={day} aria-label={day} className="flex flex-col">
            <h3 className="text-subtle-foreground mb-1 text-xs font-medium">
              {day}
            </h3>
            <ol className="flex flex-col">
              {all.map((entry) => (
                <Entry key={entry.id} entry={entry} subject={subject} id={id} />
              ))}
            </ol>
          </section>
        ))
      )}
      {more.hasNextPage ? (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground w-fit"
          isLoading={more.isFetchingNextPage}
          onClick={() => void more.fetchNextPage()}
        >
          {t("Show more")}
        </Button>
      ) : null}
    </div>
  );
}

/** A note, or something to do. */
function Write({
  subject,
  id,
  about,
}: {
  subject: TSubject;
  id: string;
  about?: { contactId?: string; dealId?: string };
}) {
  const [what, setWhat] = useState<"note" | "task">("note");
  const { add } = useNoteActions(subject, id);
  return (
    <div className="border-input focus-within:border-subtle-foreground focus-within:ring-ring/8 rounded-xl border transition-[border-color,box-shadow] focus-within:ring-3">
      {what === "note" ? (
        <NoteForm
          isSaving={add.isPending}
          onSave={(note, done) => add.mutate(note, { onSuccess: done })}
          tabs={about ? <Kinds value={what} onChange={setWhat} /> : null}
        />
      ) : (
        <div className="flex flex-col">
          <AddTask autoFocus about={about} className="px-3.5 pt-2" />
          <div className="flex h-11 items-center px-2">
            <Kinds value={what} onChange={setWhat} />
          </div>
        </div>
      )}
    </div>
  );
}

const Kinds = ({
  value,
  onChange,
}: {
  value: "note" | "task";
  onChange: (value: "note" | "task") => void;
}) => (
  <Segmented
    label={t("What to add")}
    value={value}
    onChange={onChange}
    className="h-7"
    options={[
      { value: "note", label: t("Note") },
      { value: "task", label: t("Task") },
    ]}
  />
);

function NoteForm({
  note,
  isSaving,
  onSave,
  onCancel,
  tabs,
}: {
  /** The one that is being changed. */
  note?: TNote;
  isSaving: boolean;
  onSave: (
    note: { text: string; files: TNote["files"] },
    done: () => void,
  ) => void;
  onCancel?: () => void;
  tabs?: React.ReactNode;
}) {
  const [text, setText] = useState(note?.text ?? "");
  const files = useNoteFiles(note?.files ?? []);
  const canSave =
    (text.trim() !== "" || files.value.length > 0) && !files.isUploading;
  const save = () => {
    if (!canSave || isSaving) return;
    onSave({ text: text.trim(), files: files.value }, () => {
      setText("");
      files.set([]);
    });
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        void files.add(event.dataTransfer.files);
      }}
    >
      <textarea
        value={text}
        maxLength={NOTE_MAX}
        rows={1}
        autoFocus={!!note}
        aria-label={t("Note")}
        placeholder={t("Write a note")}
        onChange={(event) => setText(event.target.value)}
        onPaste={(event) => {
          if (event.clipboardData.files.length > 0)
            void files.add(event.clipboardData.files);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            save();
          }
          if (event.key === "Escape") onCancel?.();
        }}
        className="placeholder:text-subtle-foreground touch:text-base block field-sizing-content max-h-96 min-h-11 w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm outline-none"
      />
      <SnippetAttachments
        size="sm"
        attachments={files.value}
        onRemove={files.remove}
        className="px-3.5 pt-2"
      />
      <div className="flex h-11 items-center gap-1 px-2">
        {tabs}
        <NoteFiles files={files} />
        <span className="flex-1" />
        {onCancel ? (
          <Button type="button" variant="ghost" size="xs" onClick={onCancel}>
            {t("Cancel")}
          </Button>
        ) : null}
        {canSave || isSaving ? (
          <Button
            type="submit"
            size="xs"
            isLoading={isSaving}
            title={t("Ctrl or ⌘ and Enter")}
          >
            {t("Save")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

// --- What happened ------------------------------------------------------------------

/** Its sign, what it says, and when. A line leads from one to the next. */
function Line({
  icon,
  tone,
  at,
  children,
  menu,
}: {
  icon: string;
  tone?: string;
  at: string;
  children: React.ReactNode;
  menu?: React.ReactNode;
}) {
  return (
    <li className="group/row relative grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-3 py-2 not-last:before:absolute not-last:before:top-8 not-last:before:bottom-[-0.4rem] not-last:before:left-[0.625rem] not-last:before:w-px not-last:before:bg-(--border)">
      <span className="grid h-5 place-items-center">
        <Icon
          icon={icon}
          className={cn("size-4", tone ?? "text-subtle-foreground")}
          aria-hidden
        />
      </span>
      <div className="min-w-0 text-sm leading-5 break-words">{children}</div>
      <span className="flex h-5 items-center gap-1">
        {menu}
        <time
          dateTime={at}
          title={formatExact(at)}
          className="text-subtle-foreground text-xs tabular-nums"
        >
          {formatClock(at)}
        </time>
      </span>
    </li>
  );
}

/** Whose doing it was, at the start of a sentence. */
function useNames() {
  const team = useTeam();
  const { user } = useAuth();
  const nameOf = (id: string | null) =>
    id === user.id
      ? t("You")
      : (team.find((one) => one.id === id)?.fullName ?? t("Someone"));
  return {
    me: user.id,
    nameOf,
    doerOf: (doer: TDoer) =>
      doer.by === "team"
        ? nameOf(doer.userId)
        : doer.by === "ai"
          ? t("The AI")
          : doer.by === "api"
            ? (doer.name ?? t("The API"))
            : t("An automation"),
  };
}

const Stage = ({ stage }: { stage: TStageThen | null }) => (
  <span className="text-foreground inline-flex items-center gap-1.5 align-bottom font-medium">
    <Dot colour={stage?.colour} />
    {stage?.name ?? t("no stage")}
  </span>
);
const Quiet = ({ children }: { children: React.ReactNode }) => (
  <span className="text-muted-foreground">{children}</span>
);

function Entry({
  entry,
  subject,
  id,
}: {
  entry: TTimelineEntry;
  subject: TSubject;
  id: string;
}) {
  const { me, nameOf, doerOf } = useNames();
  const { at } = entry;
  switch (entry.kind) {
    case "note":
      return (
        <NoteEntry
          note={entry.note}
          deal={subject === "deal" ? null : entry.deal}
          subject={subject}
          id={id}
          author={nameOf(entry.note.authorId)}
        />
      );
    case "chat":
      return (
        <Line icon={logoFor(entry.platform)} at={at}>
          <Link
            href={`/inbox?chat=${entry.conversationId}`}
            prefetch={false}
            className="group/chat focus-visible:ring-ring/50 block rounded focus-visible:ring-2 focus-visible:outline-none"
          >
            <span className="font-medium group-hover/chat:underline">
              {tn(entry.theirs + entry.ours, "{n} message", "{n} messages")}
            </span>
            {entry.hasAi ? (
              <Icon
                icon="solar:sparkles-linear"
                className="text-brand-text ml-1.5 inline size-3.5 align-[-0.15em]"
                aria-label={t("The AI answered")}
              />
            ) : null}
            <span className="text-muted-foreground line-clamp-1">
              {NO_TEXT()[entry.last] ?? entry.last}
            </span>
          </Link>
        </Line>
      );
    case "campaign":
      return (
        <Line icon="solar:megaphone-linear" at={at}>
          <Quiet>
            {tx(
              entry.status === "READ"
                ? t("Read {campaign}")
                : entry.status === "FAILED"
                  ? t("Did not get {campaign}")
                  : t("Got {campaign}"),
              {
                campaign: (
                  <Link
                    href={`/${PLATFORM_META[entry.platform as TPlatform]?.channel}/campaigns/${entry.broadcastId}`}
                    prefetch={false}
                    className="text-foreground font-medium hover:underline"
                  >
                    {entry.name}
                  </Link>
                ),
              },
            )}
          </Quiet>
        </Line>
      );
    case "task":
      return (
        <Line icon="solar:check-circle-bold" tone="text-success" at={at}>
          <Quiet>
            {tx("{who} did {task}", {
              who: nameOf(entry.doneBy),
              task: (
                <span className="text-foreground font-medium">
                  {entry.title}
                </span>
              ),
            })}
          </Quiet>
        </Line>
      );
  }
  const who = doerOf(entry.doer);
  switch (entry.event) {
    case "added":
      return (
        <Line
          icon={
            subject === "company"
              ? "solar:buildings-2-linear"
              : "solar:user-plus-rounded-linear"
          }
          at={at}
        >
          <Quiet>{t("Added")}</Quiet>
        </Line>
      );
    case "stage":
      return (
        <Line icon="solar:flag-linear" at={at}>
          <Quiet>
            {tx("{who} moved them to {stage}", {
              who,
              stage: <Stage stage={entry.to} />,
            })}
          </Quiet>
        </Line>
      );
    case "tags":
      return (
        <Line icon="solar:tag-linear" at={at}>
          <span className="text-muted-foreground flex flex-wrap items-center gap-1">
            {tx(
              entry.removed.length === 0
                ? t("{who} added {added}")
                : entry.added.length === 0
                  ? t("{who} removed {removed}")
                  : t("{who} added {added} and removed {removed}"),
              {
                who,
                added: entry.added.map((tag) => (
                  <TagBadge key={tag} name={tag} />
                )),
                removed: entry.removed.map((tag) => (
                  <TagBadge key={tag} name={tag} />
                )),
              },
            )}
          </span>
        </Line>
      );
    case "owner":
      return (
        <Line icon="solar:user-check-rounded-linear" at={at}>
          <Quiet>
            {entry.to === null
              ? t("{who} left them to nobody", { who })
              : entry.doer.by === "team" && entry.doer.userId === entry.to
                ? t("{who} took them on", { who })
                : t("{who} gave them to {name}", {
                    who,
                    name: entry.to === me ? t("you") : nameOf(entry.to),
                  })}
          </Quiet>
        </Line>
      );
    case "company":
      return (
        <Line icon="solar:buildings-2-linear" at={at}>
          <Quiet>
            {entry.to
              ? tx("{who} put them at {company}", {
                  who,
                  company: (
                    <Link
                      href={`/companies/${entry.to.id}`}
                      prefetch={false}
                      className="text-foreground font-medium hover:underline"
                    >
                      {entry.to.name}
                    </Link>
                  ),
                })
              : t("{who} took out their company", { who })}
          </Quiet>
        </Line>
      );
  }
  const { deal } = entry;
  const name =
    subject === "deal" ? (
      t("it|a deal that someone moved, won or lost")
    ) : (
      <Link
        href={`/deals/${deal.id}`}
        prefetch={false}
        className="text-foreground font-medium hover:underline"
      >
        {deal.name}
      </Link>
    );
  const amount =
    deal.amount === null ? null : (
      <Amount value={deal.amount} className="text-muted-foreground ml-2" />
    );
  switch (entry.event) {
    case "deal-added":
      return (
        <Line icon="solar:hand-money-linear" at={at}>
          <Quiet>{tx("{who} added {deal}", { who, deal: name })}</Quiet>
          {amount}
        </Line>
      );
    case "deal-stage":
      return (
        <Line icon="solar:round-arrow-right-linear" at={at}>
          <Quiet>
            {tx("{who} moved {deal} to {stage}", {
              who,
              deal: name,
              stage: <Stage stage={entry.to} />,
            })}
          </Quiet>
        </Line>
      );
    case "deal-won":
      return (
        <Line icon="solar:cup-star-bold" tone="text-success" at={at}>
          <Quiet>{tx("{who} won {deal}", { who, deal: name })}</Quiet>
          {amount}
        </Line>
      );
    case "deal-lost":
      return (
        <Line icon="solar:close-circle-bold" tone="text-destructive" at={at}>
          <Quiet>{tx("{who} lost {deal}", { who, deal: name })}</Quiet>
          {entry.reason ? (
            <span className="text-muted-foreground block">{entry.reason}</span>
          ) : null}
        </Line>
      );
    case "deal-reopened":
      return (
        <Line icon="solar:restart-linear" at={at}>
          <Quiet>{tx("{who} reopened {deal}", { who, deal: name })}</Quiet>
        </Line>
      );
  }
}

/** What the API puts there for a message without words; anything else is the message. */
const NO_TEXT = inWords((): Record<string, string> => ({
  Photo: t("Photo"),
  Video: t("Video"),
  "Voice message": t("Voice message"),
  File: t("File"),
  Sticker: t("Sticker"),
  Message: t("Message"),
}));

const logoFor = (platform: TCrmPlatform) =>
  PLATFORM_META[platform as TPlatform]?.logo ?? "solar:chat-round-dots-linear";

/** In the colour of what the team wrote: it is theirs, and only theirs to read. */
function NoteEntry({
  note,
  deal,
  subject,
  id,
  author,
}: {
  note: TNote;
  deal: { id: string; name: string } | null;
  subject: TSubject;
  id: string;
  author: string;
}) {
  const { user } = useAuth();
  const { change, remove } = useNoteActions(subject, id);
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const isMine = note.authorId === user.id;
  const mayDelete = isMine || user.role === "OWNER";
  const menuFrom = useRef<HTMLDivElement>(null);
  return (
    <Line
      icon="solar:notes-linear"
      at={note.createdAt}
      menu={
        mayDelete && !isEditing ? (
          <span className="touch:opacity-100 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-data-[state=open]:opacity-100">
            <RowMenu label={t("Actions for this note")}>
              {isMine ? (
                <DropdownMenuItem onSelect={() => setIsEditing(true)}>
                  <Icon
                    icon="solar:pen-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Edit")}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => setIsDeleting(true)}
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
        ) : null
      }
    >
      <p className="text-muted-foreground">
        {deal
          ? tx("{who} on {deal}", {
              who: author,
              deal: (
                <Link
                  href={`/deals/${deal.id}`}
                  prefetch={false}
                  className="hover:text-foreground hover:underline"
                >
                  {deal.name}
                </Link>
              ),
            })
          : author}
        {note.editedAt ? (
          <span className="text-subtle-foreground text-xs">
            {" · "}
            {t("edited")}
          </span>
        ) : null}
      </p>
      <div ref={menuFrom} className="bg-muted mt-1 rounded-xl rounded-tl-md">
        {isEditing ? (
          <NoteForm
            note={note}
            isSaving={change.isPending}
            onCancel={() => setIsEditing(false)}
            onSave={(next) =>
              change.mutate(
                { id: note.id, ...next },
                { onSuccess: () => setIsEditing(false) },
              )
            }
          />
        ) : (
          <div className="flex flex-col gap-2 px-3.5 py-2.5">
            {note.text ? (
              <p className="whitespace-pre-wrap">{note.text}</p>
            ) : null}
            <SnippetAttachments size="sm" attachments={note.files} />
          </div>
        )}
      </div>
      <ConfirmDialog
        open={isDeleting}
        onOpenChange={setIsDeleting}
        title={t("Delete this note?")}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={async () => {
          await remove.mutateAsync(note.id);
          setIsDeleting(false);
        }}
      />
    </Line>
  );
}
