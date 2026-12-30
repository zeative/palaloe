"use client";

import {
  useCallback,
  useRef,
  useState,
  type DragEvent,
  type ChangeEvent,
} from "react";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { t, tn } from "@/i18n";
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
    throw new Error(t("The CSV is empty or has no data rows."));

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
      t("No WhatsApp column found. Columns detected: {columns}", {
        columns: headers.join(", "),
      }),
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
        setError(t("Only .csv files are supported."));
        return;
      }

      setError(null);
      setFileName(file.name);

      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const contacts = parseCSV(e.target?.result as string);
          if (contacts.length === 0) {
            setError(t("No valid WhatsApp numbers were found in this CSV."));
            onChange([]);
            return;
          }
          onChange(contacts);
        } catch (err) {
          setError(
            err instanceof Error ? err.message : t("Couldn't read this CSV."),
          );
          onChange([]);
        }
      };
      reader.onerror = () => setError(t("Couldn't read this file."));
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
    <div className="flex flex-col gap-1.5">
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
        className={cn(
          "focus-visible:ring-ring/50 flex h-14 w-full items-center gap-3 rounded-lg border border-dashed px-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none",
          isDragging
            ? "border-foreground bg-accent"
            : "border-input hover:border-subtle-foreground/60",
          !loaded && !isDragging && "texture-dots",
        )}
      >
        <Icon
          icon={
            loaded
              ? "solar:file-check-linear"
              : "solar:upload-minimalistic-linear"
          }
          className="text-muted-foreground size-4 shrink-0"
          aria-hidden
        />
        <span className="min-w-0 flex-1 truncate font-medium">
          {loaded
            ? fileName
            : isDragging
              ? t("Drop it")
              : t("Choose or drop a CSV")}
        </span>
        <span className="text-subtle-foreground shrink-0 text-xs tabular-nums">
          {loaded
            ? tn(value.length, "{n} number", "{n} numbers")
            : t("Needs a WhatsApp column")}
        </span>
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
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
      <div className="flex gap-1">
        {loaded ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={clearImport}
            className="text-muted-foreground -ml-2"
          >
            {t("Remove")}
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={downloadTemplate}
            className="text-muted-foreground -ml-2"
          >
            <Icon icon="solar:download-minimalistic-linear" aria-hidden />
            {t("Example file")}
          </Button>
        )}
      </div>
    </div>
  );
}
