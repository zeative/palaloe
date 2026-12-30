"use client";

import {
  CRM_IMPORT_ROWS,
  type TCrmImportResult,
  type TCrmPhoneBook,
  apiUrl,
  formatWhatsappNumber,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { t, tn } from "@/i18n";
import { useChannels } from "@/services/channels";
import { useFields } from "@/services/fields";
import { useMay } from "@/stores/auth";
import { type TApiError, request } from "@/utils/api";
import { cn } from "@/utils/classname";
import { type TImportRow, readContacts } from "@/utils/read-contacts";

const MAX_BYTES = 10 * 1024 * 1024;
/** Letters in one request: the API takes a megabyte. */
const MAX_REQUEST = 700_000;
const PREVIEW = 4;

const EMPTY: TCrmImportResult = { added: 0, updated: 0, kept: 0, invalid: 0 };

/** A part at a time: a long file is no reason for one very long request. */
async function importRows(
  rows: TImportRow[],
  known: "keep" | "update",
  onProgress: (done: number) => void,
) {
  const total = { ...EMPTY };
  for (let i = 0; i < rows.length;) {
    let next = rows.slice(i, i + CRM_IMPORT_ROWS);
    // Rows with a lot in them go in smaller parts.
    while (next.length > 1 && JSON.stringify(next).length > MAX_REQUEST)
      next = next.slice(0, Math.ceil(next.length / 2));
    const part = await request<TCrmImportResult>(
      "post",
      apiUrl.crm.contactsImport,
      { rows: next, known },
    );
    for (const key of Object.keys(total) as (keyof TCrmImportResult)[])
      total[key] += part[key];
    i += next.length;
    onProgress(i);
  }
  return total;
}

/** Brings contacts in: from a file, or from a phone that is linked here. */
export default function DialogImport({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (busy ? null : onOpenChange(next))}
    >
      <DialogContent
        className="max-w-md"
        aria-describedby={undefined}
        showCloseButton={!busy}
      >
        {/* Starts anew each time it opens. */}
        <Import onBusy={setBusy} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Import({
  onBusy,
  onClose,
}: {
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<ReturnType<typeof readContacts> | null>(
    null,
  );
  const [known, setKnown] = useState<"keep" | "update">("keep");
  const [done, setDone] = useState(0);

  const bringIn = useMutation<
    TCrmImportResult,
    TApiError,
    { rows: TImportRow[] } | { channelId: string }
  >({
    mutationFn: (from) => {
      onBusy(true);
      return "rows" in from
        ? importRows(from.rows, known, setDone)
        : request("post", apiUrl.crm.contactsOnPhone, from);
    },
    onSettled: () => {
      onBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });

  if (bringIn.data) return <Imported result={bringIn.data} onClose={onClose} />;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("Import contacts")}</DialogTitle>
      </DialogHeader>
      {file ? (
        <>
          <Preview rows={file.rows} />
          {file.unreachable > 0 ? (
            <p className="text-muted-foreground text-xs">
              {tn(
                file.unreachable,
                "{n} row without a number left out",
                "{n} rows without a number left out",
              )}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium">{t("Already here")}</span>
            <Segmented
              label={t("Contacts that are already here")}
              value={known}
              onChange={setKnown}
              options={[
                { value: "keep", label: t("Leave") },
                { value: "update", label: t("Update") },
              ]}
            />
          </div>
        </>
      ) : (
        <>
          <PickFile onRead={setFile} />
          <Phones
            busy={bringIn.isPending}
            onPick={(channelId) => bringIn.mutate({ channelId })}
          />
        </>
      )}
      {bringIn.error ? (
        <p role="alert" className="text-destructive text-sm">
          {bringIn.error.message}
        </p>
      ) : null}
      {file ? (
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={bringIn.isPending}
            onClick={() => setFile(null)}
          >
            {t("Another file")}
          </Button>
          <Button
            isLoading={bringIn.isPending}
            onClick={() => bringIn.mutate({ rows: file.rows })}
          >
            {bringIn.isPending && file.rows.length > CRM_IMPORT_ROWS
              ? t("{done} of {all}", { done, all: file.rows.length })
              : t("Import {n}", { n: file.rows.length })}
          </Button>
        </DialogFooter>
      ) : null}
    </>
  );
}

function PickFile({
  onRead,
}: {
  onRead: (file: ReturnType<typeof readContacts>) => void;
}) {
  const fields = useFields("contact");
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async (file?: File | null) => {
    if (!file) return;
    setError(null);
    if (/\.xlsx?$/i.test(file.name))
      return setError(t("Save it as CSV in Excel first, then drop that file."));
    if (file.size > MAX_BYTES) return setError(t("That file is over 10 MB."));
    setReading(true);
    try {
      const read = readContacts(await file.text(), fields);
      if (read.rows.length > 0) return onRead(read);
      setError(
        t("No numbers found. It needs a column with a name like “Phone”."),
      );
    } catch {
      setError(t("Couldn't read that file."));
    } finally {
      setReading(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={reading}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void accept(e.dataTransfer.files[0]);
        }}
        className={cn(
          "focus-visible:ring-ring/50 flex h-32 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed transition-colors focus-visible:ring-2 focus-visible:outline-none",
          dragging
            ? "border-foreground bg-accent"
            : "texture-dots border-input hover:border-subtle-foreground/60",
        )}
      >
        {reading ? (
          <Spinner className="text-muted-foreground" />
        ) : (
          <Icon
            icon="solar:file-text-linear"
            className="text-muted-foreground mb-1 size-6"
            aria-hidden
          />
        )}
        <span className="text-sm font-medium">
          {dragging ? t("Drop it") : t("Choose or drop a file")}
        </span>
        <span className="text-subtle-foreground text-xs">
          {t("CSV from Excel or Google Contacts, or a phone's .vcf")}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.vcf,.txt,text/csv,text/vcard"
        className="hidden"
        onChange={(e) => {
          void accept(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The address books of the phones linked by their QR code. The owner's only. */
function Phones({
  busy,
  onPick,
}: {
  busy: boolean;
  onPick: (channelId: string) => void;
}) {
  const mayConnect = useMay()("connections", "edit");
  const { data: channels } = useChannels();
  const linked = channels?.some(
    (one) => one.externalChannelId.startsWith("web:") && one.canSend,
  );
  const { data: books } = useQuery({
    queryKey: ["contacts", "on-phone"],
    queryFn: () => request<TCrmPhoneBook[]>("get", apiUrl.crm.contactsOnPhone),
    enabled: mayConnect && linked,
    staleTime: 30_000,
  });
  if (!mayConnect || !linked) return null;
  if (!books) return <Skeleton className="h-16 rounded-2xl" />;
  return books.map(({ channelId, name, phone, saved, isNew }) => (
    <div
      key={channelId}
      className="flex items-center gap-3 rounded-2xl border px-3.5 py-3"
    >
      <Icon
        icon="solar:smartphone-linear"
        className="text-muted-foreground size-6 shrink-0"
        aria-hidden
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">
          {phone ? formatWhatsappNumber(phone) : name}
        </span>
        <span className="text-subtle-foreground text-xs tabular-nums">
          {saved === 0
            ? t(
                "No saved names yet. The phone sends them within a few minutes.",
              )
            : tn(
                saved,
                "{n} saved name, {added} new",
                "{n} saved names, {added} new",
                { added: isNew },
              )}
        </span>
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={isNew === 0}
        isLoading={busy}
        onClick={() => onPick(channelId)}
      >
        {t("Import")}
      </Button>
    </div>
  ));
}

function Preview({ rows }: { rows: TImportRow[] }) {
  return (
    <ul className="flex flex-col gap-3 rounded-2xl border px-3.5 py-3">
      {rows.slice(0, PREVIEW).map((row, i) => (
        <li key={i} className="flex items-center gap-3">
          <ContactAvatar name={row.name} size={32} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium">
              {row.name || t("No name")}
            </span>
            <span className="text-subtle-foreground truncate text-xs tabular-nums">
              {row.phone ?? (row.instagram ? `@${row.instagram}` : row.email)}
              {row.tags?.length ? ` · ${row.tags.join(", ")}` : null}
            </span>
          </span>
        </li>
      ))}
      {rows.length > PREVIEW ? (
        <li className="text-subtle-foreground pl-11 text-xs tabular-nums">
          {t("and {n} more", { n: rows.length - PREVIEW })}
        </li>
      ) : null}
    </ul>
  );
}

function Imported({
  result,
  onClose,
}: {
  result: TCrmImportResult;
  onClose: () => void;
}) {
  const rest = [
    result.updated > 0 && t("{n} updated", { n: result.updated }),
    result.kept > 0 && t("{n} were here already", { n: result.kept }),
    result.invalid > 0 && t("{n} that can't be reached", { n: result.invalid }),
  ].filter(Boolean);
  return (
    <>
      <DialogHeader>
        <DialogTitle className="sr-only">{t("Contacts imported")}</DialogTitle>
      </DialogHeader>
      <div
        role="status"
        className="flex flex-col items-center gap-1 py-4 text-center"
      >
        <Icon
          icon="solar:check-circle-bold"
          className="text-success mb-1 size-9"
          aria-hidden
        />
        <p className="font-display text-lg font-bold tracking-[-0.02em]">
          {result.added > 0
            ? tn(result.added, "{n} contact added", "{n} contacts added")
            : t("Nobody new")}
        </p>
        {rest.length > 0 ? (
          <p className="text-muted-foreground text-sm">{rest.join(" · ")}</p>
        ) : null}
      </div>
      <DialogFooter>
        <Button onClick={onClose}>{t("Done")}</Button>
      </DialogFooter>
    </>
  );
}
