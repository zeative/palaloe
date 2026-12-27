"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/icon";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { getError } from "@/utils/api";
import {
  MCP_KEYS_KEY,
  useCreateMcpKey,
  useUpdateMcpKey,
  type McpDomain,
  type McpKey,
} from "../_api";
import { ConnectGuide } from "./connect-guide";
import { CopyButton, InlineError } from "./mcp-shared";

export type Revealed = { name: string; secret: string; regenerated: boolean };

const EXPIRY_OPTIONS = [
  { value: "never", label: "Never", days: null },
  { value: "30", label: "In 30 days", days: 30 },
  { value: "90", label: "In 90 days", days: 90 },
  { value: "365", label: "In 1 year", days: 365 },
] as const;

/** The key is shown here once; the server only keeps its hash, so there is no way to show it again. */
export function SecretReveal({ revealed }: { revealed: Revealed }) {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div
        className="border-warning/30 bg-warning/5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
        role="note"
      >
        <Icon
          icon="solar:danger-triangle-linear"
          className="text-warning mt-0.5 size-4 shrink-0"
          aria-hidden
        />
        <span>
          Copy it now. This is the only time the key is shown; store it
          somewhere safe, like a password manager.
          {revealed.regenerated
            ? " The previous key has already stopped working."
            : null}
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <span
          className="text-muted-foreground text-xs font-medium"
          id="mcp-secret-label"
        >
          API key
        </span>
        <div className="flex min-w-0 items-center gap-2">
          <code
            className="bg-muted/40 min-w-0 flex-1 rounded-lg border px-3 py-2 font-mono text-xs break-all"
            aria-labelledby="mcp-secret-label"
          >
            {revealed.secret}
          </code>
          <CopyButton
            value={revealed.secret}
            label="Copy key"
            variant="default"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Connect a client</h3>
        <ConnectGuide apiKey={revealed.secret} />
      </div>
    </div>
  );
}

export function RevealDialog({
  revealed,
  onClose,
}: {
  revealed: Revealed | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!revealed} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-5 overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {revealed?.regenerated ? "New key" : "Key created"} for{" "}
            {revealed?.name}
          </DialogTitle>
          <DialogDescription>
            Paste it into your AI client to give it read-only access.
          </DialogDescription>
        </DialogHeader>
        {revealed ? <SecretReveal revealed={revealed} /> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            I&apos;ve saved the key
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateForm({
  domains,
  onCreated,
  onCancel,
}: {
  domains: McpDomain[];
  onCreated: (revealed: Revealed) => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const queryClient = useQueryClient();
  const { mutateAsync, isPending } = useCreateMcpKey();
  const [name, setName] = useState("");
  // Analysis usually needs the whole picture, so every area starts on; the team narrows it down.
  const [selected, setSelected] = useState<string[]>(() =>
    domains.map((d) => d.id),
  );
  const [allowPii, setAllowPii] = useState(false);
  const [expiry, setExpiry] =
    useState<(typeof EXPIRY_OPTIONS)[number]["value"]>("never");
  const [errors, setErrors] = useState<{
    name?: string;
    domains?: string;
    submit?: string;
  }>({});

  const allOn = selected.length === domains.length;
  const toggle = (id: string, on: boolean) =>
    setSelected((s) =>
      domains.map((d) => d.id).filter((d) => (d === id ? on : s.includes(d))),
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const next = {
      name: trimmed
        ? undefined
        : "Enter a name, e.g. who or what will use this key.",
      domains: selected.length ? undefined : "Turn on at least one area.",
    };
    setErrors(next);
    if (next.name || next.domains) return;

    try {
      const res = await mutateAsync({
        name: trimmed,
        domains: selected,
        allowPii,
        expiresInDays:
          EXPIRY_OPTIONS.find((o) => o.value === expiry)?.days ?? null,
      });
      await queryClient.invalidateQueries({ queryKey: MCP_KEYS_KEY });
      toast.success(`API key "${trimmed}" created`);
      if (res.content)
        onCreated({
          name: trimmed,
          secret: res.content.secret,
          regenerated: false,
        });
    } catch (err) {
      setErrors({ submit: getError(err).message });
    }
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${formId}-name`}>Name</Label>
        <Input
          id={`${formId}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Claude, marketing team"
          maxLength={80}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? `${formId}-name-error` : undefined}
          autoFocus
        />
        {errors.name ? (
          <p id={`${formId}-name-error`} className="text-destructive text-xs">
            {errors.name}
          </p>
        ) : null}
      </div>

      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={
          errors.domains ? `${formId}-domains-error` : undefined
        }
      >
        <div className="flex items-center justify-between gap-2">
          <legend className="text-sm font-medium">Data areas</legend>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setSelected(allOn ? [] : domains.map((d) => d.id))}
          >
            {allOn ? "Clear all" : "Select all"}
          </Button>
        </div>
        <div className="flex flex-col divide-y rounded-lg border">
          {domains.map((d) => {
            const id = `${formId}-${d.id}`;
            return (
              <label
                key={d.id}
                htmlFor={id}
                className="flex cursor-pointer items-start gap-3 px-3 py-2.5"
              >
                <Checkbox
                  id={id}
                  checked={selected.includes(d.id)}
                  onChange={(e) => toggle(d.id, e.target.checked)}
                  className="accent-primary mt-0.5"
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium">{d.label}</span>
                  <span className="text-muted-foreground text-xs">
                    {d.description}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        {errors.domains ? (
          <p
            id={`${formId}-domains-error`}
            className="text-destructive text-xs"
          >
            {errors.domains}
          </p>
        ) : null}
      </fieldset>

      <div className="flex items-start justify-between gap-4 rounded-lg border px-3 py-2.5">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Label htmlFor={`${formId}-pii`}>Show personal data</Label>
          <p className="text-muted-foreground text-xs">
            {allowPii
              ? "Names, phone numbers, emails and handles go to the AI client as they are."
              : "Off: names, phone numbers, emails and handles are masked, e.g. B*** S*** and 0812****890."}
          </p>
        </div>
        <Switch
          id={`${formId}-pii`}
          checked={allowPii}
          onCheckedChange={setAllowPii}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${formId}-expiry`}>Expires</Label>
        <Select
          value={expiry}
          onValueChange={(v) => setExpiry(v as typeof expiry)}
        >
          <SelectTrigger id={`${formId}-expiry`} className="w-full sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EXPIRY_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-xs">
          You can revoke the key at any time, whatever you pick here.
        </p>
      </div>

      {errors.submit ? (
        <InlineError message={`Couldn't create the key. ${errors.submit}`} />
      ) : null}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isPending} isLoading={isPending}>
          {isPending ? "Creating…" : "Create key"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CreateKeyDialog({
  open,
  domains,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  domains: McpDomain[];
  onOpenChange: (open: boolean) => void;
  onCreated: (revealed: Revealed) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-5 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create API key</DialogTitle>
          <DialogDescription>
            The key gives an AI client read-only access to the areas you pick.
            You can change them later.
          </DialogDescription>
        </DialogHeader>
        {/* Remounts per open so a cancelled draft never leaks into the next key. */}
        {open ? (
          <CreateForm
            domains={domains}
            onCancel={() => onOpenChange(false)}
            onCreated={(revealed) => {
              onOpenChange(false);
              onCreated(revealed);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export type DialogTarget = { key: McpKey; returnFocus: HTMLElement | null };

// Menu items unmount on select, so focus goes back to the card's menu button explicitly.
export const restoreFocus = (target: DialogTarget | null) => (e: Event) => {
  if (target?.returnFocus?.isConnected) {
    e.preventDefault();
    target.returnFocus.focus();
  }
};

function RenameForm({
  target,
  onClose,
}: {
  target: DialogTarget;
  onClose: () => void;
}) {
  const formId = useId();
  const queryClient = useQueryClient();
  const { mutateAsync, isPending } = useUpdateMcpKey();
  const [name, setName] = useState(target.key.name);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = name.trim();
    if (!next) return setFieldError("Enter a name.");
    if (next === target.key.name) return onClose();
    setFieldError(null);
    setSubmitError(null);
    try {
      await mutateAsync({ id: target.key.id, name: next });
      await queryClient.invalidateQueries({ queryKey: MCP_KEYS_KEY });
      toast.success(`Renamed to "${next}"`);
      onClose();
    } catch (err) {
      setSubmitError(getError(err).message);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${formId}-name`}>Name</Label>
        <Input
          id={`${formId}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          aria-invalid={!!fieldError}
          autoFocus
        />
        {fieldError ? (
          <p className="text-destructive text-xs">{fieldError}</p>
        ) : null}
      </div>
      {submitError ? (
        <InlineError message={`Couldn't rename the key. ${submitError}`} />
      ) : null}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isPending} isLoading={isPending}>
          {isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function RenameDialog({
  target,
  onClose,
}: {
  target: DialogTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={restoreFocus(target)}
      >
        <DialogHeader>
          <DialogTitle>Rename API key</DialogTitle>
          <DialogDescription>
            Only the label changes. The key itself keeps working.
          </DialogDescription>
        </DialogHeader>
        {target ? (
          <RenameForm key={target.key.id} target={target} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
