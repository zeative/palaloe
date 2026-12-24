"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Papa from "papaparse";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/utils/api";
import { cn } from "@/utils/classname";
import { ChannelLogo, nf } from "../contact-shared";
import { serverMessage } from "./contact-form";

const MAX_BYTES = 10 * 1024 * 1024;
const HEADERS = [
  "name",
  "category",
  "no_whatsapp",
  "instagram_username",
  "email",
  "tags",
] as const;
const TEMPLATE =
  'name,category,no_whatsapp,instagram_username,email,tags\nJohn Doe,WHATSAPP,6281234567890,,john@example.com,"vip, promo"\nJane Doe,INSTAGRAM,,janedoe,,webinar\n';

type Mode = "skip" | "replace";
type Stage = "select" | "parsing" | "preview" | "uploading" | "done" | "error";

type ImportRow = {
  name: string;
  category: "WHATSAPP" | "INSTAGRAM";
  noWhatsapp?: string;
  instagramUsername?: string;
  email?: string;
  tags?: string[];
};

type Parsed = {
  file: File;
  rows: ImportRow[];
  skippedNoName: number;
  unknownCategory: number;
  missingHandle: number;
};

type Result = {
  created: number;
  updated: number;
  skipped: number;
  total: number;
};

function downloadTemplate() {
  const blob = new Blob([TEMPLATE], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "contacts-import-template.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

async function parseFile(file: File): Promise<Parsed | string> {
  const text = (await file.text()).replace(/^\uFEFF/, "");
  // Papa sniffs the delimiter, so Excel exports that use ";" (common in id-ID locales) parse too.
  const { data } = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
  if (data.length < 2) return "The file is empty or has only a header row.";

  const headers = data[0].map((h) => String(h).toLowerCase().trim());
  const idx = Object.fromEntries(
    HEADERS.map((h) => [h, headers.indexOf(h)]),
  ) as Record<(typeof HEADERS)[number], number>;
  if (idx.name === -1 || idx.category === -1) {
    return `Missing required column${idx.name === -1 && idx.category === -1 ? "s" : ""}: ${[
      idx.name === -1 && "name",
      idx.category === -1 && "category",
    ]
      .filter(Boolean)
      .join(", ")}. Check the header row matches the template.`;
  }

  const cell = (r: string[], i: number) =>
    i > -1 ? String(r[i] ?? "").trim() : "";
  let skippedNoName = 0;
  let unknownCategory = 0;
  let missingHandle = 0;
  const rows: ImportRow[] = [];

  for (const r of data.slice(1)) {
    const name = cell(r, idx.name);
    if (!name) {
      skippedNoName++;
      continue;
    }
    const rawCategory = cell(r, idx.category).toUpperCase();
    if (rawCategory !== "WHATSAPP" && rawCategory !== "INSTAGRAM")
      unknownCategory++;
    const row: ImportRow = {
      name,
      category: rawCategory === "INSTAGRAM" ? "INSTAGRAM" : "WHATSAPP",
    };
    const wa = cell(r, idx.no_whatsapp);
    const ig = cell(r, idx.instagram_username).replace(/^@/, "");
    const email = cell(r, idx.email);
    const tags = cell(r, idx.tags);
    if (wa) row.noWhatsapp = wa;
    if (ig) row.instagramUsername = ig;
    if (email) row.email = email;
    if (tags)
      row.tags = tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
    if (
      (row.category === "WHATSAPP" && !wa) ||
      (row.category === "INSTAGRAM" && !ig)
    )
      missingHandle++;
    rows.push(row);
  }

  if (rows.length === 0) return "No rows with a name were found.";
  return { file, rows, skippedNoName, unknownCategory, missingHandle };
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <>{Math.max(0, Math.floor((now - since) / 1000))}s</>;
}

function Notice({
  tone,
  icon,
  children,
}: {
  tone: "error" | "warn";
  icon: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm",
        tone === "error"
          ? "border-destructive/30 bg-destructive/5"
          : "border-warning/30 bg-warning/5",
      )}
      role={tone === "error" ? "alert" : undefined}
    >
      <Icon
        icon={icon}
        className={cn(
          "mt-0.5 size-4 shrink-0",
          tone === "error" ? "text-destructive" : "text-warning",
        )}
        aria-hidden
      />
      <div>{children}</div>
    </div>
  );
}

export default function DialogImport({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>("select");
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const busy = stage === "parsing" || stage === "uploading";

  const reset = () => {
    setStage("select");
    setFileError(null);
    setParsed(null);
    setMode(null);
    setResult(null);
    setUploadError(null);
  };

  const close = (next: boolean) => {
    if (busy) return;
    onOpenChange(next);
    if (!next) reset();
  };

  const accept = async (file?: File | null) => {
    if (!file) return;
    setFileError(null);
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setFileError(
        `"${file.name}" isn't a CSV file. Save it as .csv and try again.`,
      );
      return;
    }
    if (file.size > MAX_BYTES) {
      setFileError(
        `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 10 MB.`,
      );
      return;
    }
    setStage("parsing");
    try {
      const res = await parseFile(file);
      if (typeof res === "string") {
        setFileError(res);
        setStage("select");
        return;
      }
      setParsed(res);
      setStage("preview");
    } catch {
      setFileError(
        "Couldn't read this file. Check it's a valid CSV and try again.",
      );
      setStage("select");
    }
  };

  const upload = async () => {
    if (!parsed || !mode) return;
    setStage("uploading");
    setUploadError(null);
    setStartedAt(Date.now());
    try {
      const { data } = await api.post("/crm/contacts/bulk-import", {
        rows: parsed.rows,
        mode,
      });
      const res = data?.content || data?.data || data;
      const summary: Result = {
        created: res?.created ?? 0,
        updated: res?.updated ?? 0,
        skipped: res?.skipped ?? 0,
        total: parsed.rows.length,
      };
      setResult(summary);
      setStage("done");
      toast.success(
        `Import finished: ${nf.format(summary.created)} added, ${nf.format(summary.updated)} updated`,
      );
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
    } catch (err) {
      setUploadError(
        serverMessage(
          err,
          "The server couldn't import this file. Your file is unchanged — try again.",
        ),
      );
      setStage("error");
    }
  };

  const channels = parsed
    ? {
        wa: parsed.rows.filter((r) => r.category === "WHATSAPP").length,
        ig: parsed.rows.filter((r) => r.category === "INSTAGRAM").length,
      }
    : { wa: 0, ig: 0 };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        className="max-w-2xl gap-0 p-6"
        showCloseButton={!busy}
        onInteractOutside={(e) => busy && e.preventDefault()}
      >
        <DialogHeader className="gap-1.5 pb-5">
          <DialogTitle>Import contacts</DialogTitle>
          <DialogDescription>
            Upload a CSV, check the preview, then choose how to handle numbers
            or usernames you already have.
          </DialogDescription>
        </DialogHeader>

        <ol
          className="mb-5 flex items-center gap-2 text-xs"
          aria-label="Import steps"
        >
          {[
            {
              key: "file",
              label: "Choose file",
              done: stage !== "select" && stage !== "parsing",
            },
            {
              key: "review",
              label: "Review",
              done:
                stage === "uploading" || stage === "done" || stage === "error",
            },
            { key: "import", label: "Import", done: stage === "done" },
          ].map((s, i, all) => {
            const active =
              (s.key === "file" &&
                (stage === "select" || stage === "parsing")) ||
              (s.key === "review" && stage === "preview") ||
              (s.key === "import" &&
                (stage === "uploading" || stage === "error"));
            return (
              <li
                key={s.key}
                className="flex items-center gap-2"
                aria-current={active ? "step" : undefined}
              >
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full border text-[11px] font-medium tabular-nums",
                    s.done &&
                      "border-primary bg-primary text-primary-foreground",
                    active && !s.done && "border-primary text-primary",
                    s.key === "import" &&
                      stage === "error" &&
                      "border-destructive text-destructive",
                  )}
                >
                  {s.done ? (
                    <Icon icon="lucide:check" className="size-3" aria-hidden />
                  ) : s.key === "import" && stage === "error" ? (
                    "!"
                  ) : (
                    i + 1
                  )}
                </span>
                <span
                  className={cn(
                    active
                      ? "text-foreground font-medium"
                      : "text-muted-foreground",
                  )}
                >
                  {s.label}
                </span>
                {i < all.length - 1 ? (
                  <span className="bg-border h-px w-6" aria-hidden />
                ) : null}
              </li>
            );
          })}
        </ol>

        {stage === "select" || stage === "parsing" ? (
          <div className="flex flex-col gap-4">
            <button
              type="button"
              disabled={stage === "parsing"}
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
                "flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
                "hover:bg-muted/40 focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
                dragging && "border-primary bg-primary/5",
                fileError && "border-destructive/50",
              )}
            >
              {stage === "parsing" ? (
                <>
                  <Icon
                    icon="lucide:loader-2"
                    className="text-muted-foreground size-8 animate-spin"
                    aria-hidden
                  />
                  <span className="text-sm font-medium" role="status">
                    Reading file…
                  </span>
                </>
              ) : (
                <>
                  <Icon
                    icon="lucide:file-spreadsheet"
                    className="text-muted-foreground size-8"
                    aria-hidden
                  />
                  <span className="text-sm font-medium">
                    Drop a CSV here, or click to choose one
                  </span>
                  <span className="text-muted-foreground text-xs">
                    Up to 10 MB · header row first
                  </span>
                </>
              )}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                void accept(e.target.files?.[0]);
                e.target.value = "";
              }}
            />

            {fileError ? (
              <Notice tone="error" icon="lucide:alert-circle">
                {fileError}
              </Notice>
            ) : null}

            <div className="bg-muted/30 flex flex-col gap-3 rounded-xl border p-4 text-sm sm:flex-row sm:items-start sm:justify-between">
              <div className="flex flex-col gap-1">
                <span className="font-medium">Columns</span>
                <span className="text-muted-foreground">
                  <code className="text-xs">name</code> and{" "}
                  <code className="text-xs">category</code> (WHATSAPP or
                  INSTAGRAM) are required. Optional:{" "}
                  <code className="text-xs">no_whatsapp</code>,{" "}
                  <code className="text-xs">instagram_username</code>,{" "}
                  <code className="text-xs">email</code>,{" "}
                  <code className="text-xs">tags</code> (comma-separated in one
                  cell).
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={downloadTemplate}
                className="shrink-0"
              >
                <Icon icon="lucide:download" className="size-4" aria-hidden />
                Template
              </Button>
            </div>
          </div>
        ) : null}

        {stage === "preview" && parsed ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <Icon
                  icon="lucide:file-spreadsheet"
                  className="text-muted-foreground size-5 shrink-0"
                  aria-hidden
                />
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">
                    {parsed.file.name}
                  </span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {nf.format(parsed.rows.length)}{" "}
                    {parsed.rows.length === 1 ? "contact" : "contacts"} ready ·{" "}
                    <span className="inline-flex items-center gap-1 align-middle">
                      <ChannelLogo category="WHATSAPP" className="size-3" />{" "}
                      {nf.format(channels.wa)}
                    </span>{" "}
                    ·{" "}
                    <span className="inline-flex items-center gap-1 align-middle">
                      <ChannelLogo category="INSTAGRAM" className="size-3" />{" "}
                      {nf.format(channels.ig)}
                    </span>
                  </span>
                </div>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={reset}>
                Change file
              </Button>
            </div>

            {parsed.skippedNoName > 0 ||
            parsed.unknownCategory > 0 ||
            parsed.missingHandle > 0 ? (
              <Notice tone="warn" icon="lucide:alert-triangle">
                <ul className="flex flex-col gap-0.5">
                  {parsed.skippedNoName > 0 ? (
                    <li>
                      {nf.format(parsed.skippedNoName)} rows without a name will
                      be left out.
                    </li>
                  ) : null}
                  {parsed.unknownCategory > 0 ? (
                    <li>
                      {nf.format(parsed.unknownCategory)} rows have a blank or
                      unknown category and will be imported as WhatsApp.
                    </li>
                  ) : null}
                  {parsed.missingHandle > 0 ? (
                    <li>
                      {nf.format(parsed.missingHandle)} rows have no number or
                      username for their channel.
                    </li>
                  ) : null}
                </ul>
              </Notice>
            ) : null}

            <div className="overflow-hidden rounded-xl border">
              <div className="max-h-56 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Name</TableHead>
                      <TableHead>Number / username</TableHead>
                      <TableHead className="hidden sm:table-cell">
                        Email
                      </TableHead>
                      <TableHead className="hidden sm:table-cell">
                        Tags
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parsed.rows.slice(0, 5).map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="max-w-40 truncate text-sm font-medium">
                          {r.name}
                        </TableCell>
                        <TableCell className="text-sm">
                          <span className="inline-flex items-center gap-1.5">
                            <ChannelLogo
                              category={r.category}
                              className="size-3.5"
                            />
                            {r.category === "WHATSAPP" ? (
                              (r.noWhatsapp ?? (
                                <span className="text-muted-foreground">—</span>
                              ))
                            ) : r.instagramUsername ? (
                              `@${r.instagramUsername}`
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden max-w-40 truncate text-sm sm:table-cell">
                          {r.email ?? "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden max-w-40 truncate text-sm sm:table-cell">
                          {r.tags?.join(", ") || "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {parsed.rows.length > 5 ? (
                <p className="bg-muted/30 text-muted-foreground border-t px-4 py-2 text-xs tabular-nums">
                  Showing the first 5 of {nf.format(parsed.rows.length)} rows.
                </p>
              ) : null}
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">
                When a number or username already exists
              </legend>
              <RadioGroup
                value={mode ?? ""}
                onValueChange={(v) => setMode(v as Mode)}
                className="grid gap-2 sm:grid-cols-2"
              >
                {(
                  [
                    {
                      value: "skip",
                      title: "Keep existing",
                      body: "Skip that row and leave the saved contact as it is.",
                    },
                    {
                      value: "replace",
                      title: "Overwrite",
                      body: "Replace the saved contact with the row from this file.",
                    },
                  ] as const
                ).map((o) => (
                  <Label
                    key={o.value}
                    htmlFor={`import-mode-${o.value}`}
                    className={cn(
                      "hover:bg-muted/40 flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal transition-colors",
                      mode === o.value && "border-primary bg-primary/5",
                    )}
                  >
                    <RadioGroupItem
                      id={`import-mode-${o.value}`}
                      value={o.value}
                      className="mt-0.5"
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium">{o.title}</span>
                      <span className="text-muted-foreground text-xs">
                        {o.body}
                      </span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
          </div>
        ) : null}

        {stage === "uploading" && parsed ? (
          <div
            className="flex flex-col gap-3 rounded-xl border p-5"
            role="status"
            aria-live="polite"
          >
            <div className="flex items-center gap-3">
              <Icon
                icon="lucide:loader-2"
                className="text-muted-foreground size-5 shrink-0 animate-spin"
                aria-hidden
              />
              <div className="flex flex-col">
                <span className="text-sm font-medium">
                  Importing {nf.format(parsed.rows.length)} contacts…
                </span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  <Elapsed since={startedAt} /> elapsed · keep this window open
                  until it finishes
                </span>
              </div>
            </div>
            <div
              className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
              aria-hidden
            >
              <div className="bg-primary h-full w-1/3 animate-[contacts-import-slide_1.4s_ease-in-out_infinite] rounded-full motion-reduce:animate-none" />
            </div>
          </div>
        ) : null}

        {stage === "done" && result ? (
          <div className="flex flex-col gap-4" role="status">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Icon
                icon="lucide:check-circle-2"
                className="text-success size-5"
                aria-hidden
              />
              Import finished
            </div>
            <dl className="grid grid-cols-3 gap-3">
              {[
                { label: "Added", value: result.created },
                { label: "Updated", value: result.updated },
                { label: "Skipped", value: result.skipped },
              ].map((s) => (
                <div
                  key={s.label}
                  className="bg-card flex flex-col gap-1 rounded-xl border px-4 py-3"
                >
                  <dt className="text-muted-foreground text-xs">{s.label}</dt>
                  <dd className="text-2xl font-semibold tabular-nums">
                    {nf.format(s.value)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-muted-foreground text-xs tabular-nums">
              {nf.format(result.total)} rows sent from {parsed?.file.name}.
              {result.skipped > 0 && mode === "skip"
                ? " Skipped rows matched a contact you already had."
                : ""}
            </p>
          </div>
        ) : null}

        {stage === "error" ? (
          <Notice tone="error" icon="lucide:alert-circle">
            <span className="font-medium">Import failed.</span> {uploadError}
          </Notice>
        ) : null}

        <div className="mt-6 flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          {stage === "done" ? (
            <>
              <Button type="button" variant="outline" onClick={reset}>
                Import another file
              </Button>
              <Button type="button" onClick={() => close(false)}>
                Done
              </Button>
            </>
          ) : stage === "error" ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStage("preview")}
              >
                Back to review
              </Button>
              <Button type="button" onClick={upload}>
                Try again
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => close(false)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={upload}
                disabled={stage !== "preview" || !mode}
              >
                {stage === "uploading" ? (
                  <Icon
                    icon="lucide:loader-2"
                    className="size-4 animate-spin"
                    aria-hidden
                  />
                ) : null}
                {stage === "uploading"
                  ? "Importing…"
                  : parsed
                    ? `Import ${nf.format(parsed.rows.length)} ${parsed.rows.length === 1 ? "contact" : "contacts"}`
                    : "Import contacts"}
              </Button>
            </>
          )}
        </div>
        {stage === "preview" && !mode ? (
          <p className="text-muted-foreground mt-2 text-right text-xs">
            Choose what to do with existing contacts to continue.
          </p>
        ) : null}

        <style>{`@keyframes contacts-import-slide { 0% { transform: translateX(-100%); } 100% { transform: translateX(300%); } }`}</style>
      </DialogContent>
    </Dialog>
  );
}
