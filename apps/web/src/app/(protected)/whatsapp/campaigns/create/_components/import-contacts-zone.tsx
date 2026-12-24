"use client";

import {
  useCallback,
  useRef,
  useState,
  type DragEvent,
  type ChangeEvent,
} from "react";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils/classname";

export interface ImportedContact {
  name: string;
  phone: string;
}

interface ImportContactsZoneProps {
  value: ImportedContact[];
  onChange: (contacts: ImportedContact[]) => void;
}

const TEMPLATE_CSV =
  'name,category,no_whatsapp,instagram_username,email,tags\nJohn Doe,WHATSAPP,6281234567890,johndoe,john@example.com,"vip, promo"\n';

function parseCSV(raw: string): ImportedContact[] {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2)
    throw new Error("The CSV is empty or has no data rows.");

  const delimiter = lines[0].includes(";") ? ";" : ",";
  const headers = lines[0]
    .split(delimiter)
    .map((h) => h.trim().replace(/^"|"$/g, ""));

  const headersLower = headers.map((h) => h.toLowerCase());
  const waIndex = headersLower.findIndex(
    (h) =>
      h === "whatsapp" ||
      h === "no whatsapp" ||
      h === "nowhatsapp" ||
      h === "wa" ||
      h === "no_whatsapp",
  );
  const nameIndex = headersLower.findIndex((h) => h === "name" || h === "nama");

  if (waIndex === -1) {
    throw new Error(
      `No WhatsApp column found. Columns detected: ${headers.join(", ")}`,
    );
  }

  const contacts: ImportedContact[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i]
      .split(delimiter)
      .map((c) => c.trim().replace(/^"|"$/g, ""));
    const rawPhone = cols[waIndex] ?? "";
    const rawName = nameIndex !== -1 ? (cols[nameIndex] ?? "") : "";

    let phone = rawPhone.replace(/[\s\-()]/g, "").replace(/^\+/, "");
    // Indonesian local format: 08xxx / 8xxx → 628xxx
    if (phone.startsWith("0")) {
      phone = "62" + phone.slice(1);
    } else if (phone.startsWith("8") && !phone.startsWith("62")) {
      phone = "62" + phone;
    }
    if (!phone || !/^\d{8,15}$/.test(phone)) continue;
    if (seen.has(phone)) continue;

    seen.add(phone);
    contacts.push({ name: rawName || phone, phone });
  }

  return contacts;
}

function downloadTemplate() {
  const blob = new Blob([TEMPLATE_CSV], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "template_import_contacts.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

export function ImportContactsZone({
  value,
  onChange,
}: ImportContactsZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const processFile = useCallback(
    (file: File) => {
      if (!file.name.toLowerCase().endsWith(".csv")) {
        setError("Only .csv files are supported.");
        return;
      }

      setError(null);
      setFileName(file.name);

      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const contacts = parseCSV(e.target?.result as string);
          if (contacts.length === 0) {
            setError("No valid WhatsApp numbers were found in this CSV.");
            onChange([]);
            return;
          }
          onChange(contacts);
          toast.success(`${contacts.length} contacts read from the CSV`);
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Couldn't read this CSV.",
          );
          onChange([]);
        }
      };
      reader.onerror = () => setError("Couldn't read this file.");
      reader.readAsText(file, "UTF-8");
    },
    [onChange],
  );

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const clearImport = () => {
    onChange([]);
    setFileName(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const loaded = value.length > 0;

  return (
    <div className="flex flex-col gap-4">
      {/* A real button so the picker opens from the keyboard too; drag and drop is the extra path. */}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        aria-describedby="csv-format-hint"
        className={cn(
          "focus-visible:ring-ring flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors focus-visible:ring-2 focus-visible:outline-none",
          isDragging
            ? "border-primary bg-primary/5"
            : loaded
              ? "border-border bg-muted/30"
              : "border-border hover:bg-muted/40",
        )}
      >
        {loaded ? (
          <>
            <Icon
              icon="lucide:file-check-2"
              className="text-success size-8"
              aria-hidden
            />
            <span className="text-sm font-medium">{fileName}</span>
            <span className="text-muted-foreground text-xs">
              {value.length} valid numbers · click to choose another file
            </span>
          </>
        ) : (
          <>
            <Icon
              icon={isDragging ? "lucide:file-down" : "lucide:upload-cloud"}
              className="text-muted-foreground size-8"
              aria-hidden
            />
            <span className="text-sm">
              <span className="font-medium">Choose a CSV file</span>
              <span className="text-muted-foreground"> or drop it here</span>
            </span>
            <span className="text-muted-foreground text-xs">
              Same format as the Contacts export
            </span>
          </>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".csv"
        className="hidden"
        onChange={handleFileChange}
        tabIndex={-1}
        aria-hidden
      />

      {error ? (
        <div
          className="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
          role="alert"
        >
          <Icon
            icon="lucide:alert-circle"
            className="text-destructive mt-0.5 size-4 shrink-0"
            aria-hidden
          />
          <span>{error}</span>
        </div>
      ) : null}

      {loaded ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground text-xs font-medium">
              Preview · {value.length} contacts
            </span>
            <Button
              variant="ghost"
              size="xs"
              onClick={clearImport}
              className="text-muted-foreground"
            >
              <Icon icon="lucide:x" className="size-3.5" aria-hidden />
              Remove file
            </Button>
          </div>
          <ul className="flex max-h-48 flex-col divide-y overflow-y-auto rounded-lg border">
            {value.slice(0, 8).map((c, i) => (
              <li
                key={`${c.phone}-${i}`}
                className="flex items-center gap-2 px-3 py-2 text-xs"
              >
                <Icon
                  icon="lucide:user"
                  className="text-muted-foreground size-3 shrink-0"
                  aria-hidden
                />
                <span className="truncate font-medium">{c.name}</span>
                <span className="text-muted-foreground ml-auto shrink-0 tabular-nums">
                  {c.phone}
                </span>
              </li>
            ))}
            {value.length > 8 ? (
              <li className="text-muted-foreground px-3 py-2 text-center text-xs">
                and {value.length - 8} more
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}

      <div
        id="csv-format-hint"
        className="bg-muted/30 text-muted-foreground flex flex-col gap-3 rounded-lg border p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2">
          <Icon
            icon="lucide:info"
            className="mt-0.5 size-4 shrink-0"
            aria-hidden
          />
          <p>
            A <span className="text-foreground font-medium">WhatsApp</span>{" "}
            column (e.g. <code className="font-mono">no_whatsapp</code>) is
            required. Numbers not in your contacts are added as new contacts.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={downloadTemplate}
          className="shrink-0"
        >
          <Icon icon="lucide:download" className="size-4" aria-hidden />
          Download template
        </Button>
      </div>
    </div>
  );
}
