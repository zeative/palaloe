"use client";

import {
  DETECTOR_INFO,
  type TDetector,
  type TDetectorState,
} from "@palaloe/contracts";
import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { StatusGlyph } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { said, t } from "@/i18n";
import { useChangeDetector, useDetectors } from "@/services/detectors";
import { useChangeChecks, useChecks } from "@/services/scans";
import { REPOSITORY } from "@/constants/brand";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";

/**
 * Who looks at files, or at links. Ours is first, and the switch of all of it: the
 * others add to what it finds, and each says what it gets to see.
 */
export function Checks({
  what,
  label,
  code,
  detectors,
}: {
  what: "files" | "links";
  label: string;
  /** Where ours is written down, for whoever wants to know what it does. */
  code: string;
  detectors: readonly TDetector[];
}) {
  const canEdit = useCanEdit();
  const { data: checks } = useChecks();
  const change = useChangeChecks();
  const { data } = useDetectors();
  const [keyFor, setKeyFor] = useState<TDetector | null>(null);
  const isOn = change.isPending
    ? !!change.variables[what]
    : (checks?.[what] ?? true);
  return (
    <>
      <ul>
        <li className={ROW}>
          <span className="min-w-0 flex-1">
            <Name
              about={`${REPOSITORY}/${code}`}
              title={t("Read how it works")}
            >
              Palaloe
            </Name>
          </span>
          <Badge variant="secondary">{t("Nothing leaves")}</Badge>
          <Switch
            aria-label={label}
            checked={isOn}
            disabled={!canEdit || !checks || change.isPending}
            onCheckedChange={(next) => change.mutate({ [what]: next })}
          />
        </li>
        {detectors.map((id) => (
          <Detector
            key={id}
            id={id}
            state={data?.find((one) => one.id === id)}
            isOff={!isOn}
            onKey={() => setKeyFor(id)}
          />
        ))}
      </ul>
      {keyFor ? (
        <KeyDialog
          key={keyFor}
          id={keyFor}
          hasKey={!!data?.find(({ id }) => id === keyFor)?.hasKey}
          onClose={() => setKeyFor(null)}
        />
      ) : null}
    </>
  );
}

/** Who it is, and where they say what they do. */
function Name({
  about,
  title,
  children,
}: {
  about?: string;
  title?: string;
  children: string;
}) {
  if (!about) return <span>{children}</span>;
  return (
    <a
      href={about}
      target="_blank"
      rel="noreferrer"
      title={title ?? t("About {name}", { name: children })}
      className="group/about focus-visible:ring-ring/50 flex w-fit max-w-full items-center gap-1.5 rounded focus-visible:ring-2 focus-visible:outline-none"
    >
      <span className="truncate">{children}</span>
      <Icon
        icon="solar:arrow-right-up-linear"
        className="text-subtle-foreground group-hover/about:text-foreground size-3 shrink-0 transition-colors"
        aria-label={t("opens in a new tab")}
      />
    </a>
  );
}

const ROW =
  "flex min-h-12 items-center gap-4 border-b py-2 text-sm first:pt-0 last:border-b-0 last:pb-0";

function Detector({
  id,
  state,
  isOff,
  onKey,
}: {
  id: TDetector;
  /** Left out while it loads. */
  state?: TDetectorState;
  isOff: boolean;
  onKey: () => void;
}) {
  const canEdit = useCanEdit();
  const change = useChangeDetector();
  const { name, told, about, keyUrl } = DETECTOR_INFO[id];
  const isOn = change.isPending ? change.variables.isOn : !!state?.isOn;
  return (
    <li className={cn(ROW, isOff && "opacity-50")}>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Name about={about}>{said(name)}</Name>
        {state?.problem ? (
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <StatusGlyph shape="failed" className="size-3.5" />
            {said(state.problem)}
          </span>
        ) : null}
      </span>
      {keyUrl && state?.hasKey && canEdit ? (
        <Button variant="ghost" size="xs" onClick={onKey}>
          {t("Key")}
        </Button>
      ) : null}
      <Badge variant="secondary">{said(told)}</Badge>
      {state ? (
        <Switch
          aria-label={said(name)}
          checked={isOn}
          disabled={!canEdit || isOff || change.isPending}
          onCheckedChange={(next) => {
            if (next && keyUrl && !state.hasKey) return onKey();
            change.mutate(
              { id, isOn: next },
              { onError: (error) => toast.error(error.message) },
            );
          }}
        />
      ) : (
        <Skeleton className="h-5 w-9 rounded-full" />
      )}
    </li>
  );
}

/** Its key is tried before it is kept. */
function KeyDialog({
  id,
  hasKey,
  onClose,
}: {
  id: TDetector;
  hasKey: boolean;
  onClose: () => void;
}) {
  const change = useChangeDetector();
  const [key, setKey] = useState("");
  const { name, keyUrl } = DETECTOR_INFO[id];
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !change.isPending && onClose()}
    >
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            change.mutate(
              { id, isOn: true, key: key.trim() },
              {
                onSuccess: () => {
                  toast.success(t("{name} is on", { name }));
                  onClose();
                },
              },
            );
          }}
        >
          <Field
            id="detector-key"
            label={hasKey ? t("New API key") : t("API key")}
            error={change.error?.message}
            action={
              keyUrl ? (
                <a
                  href={keyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs"
                >
                  {t("Get a key")}
                  <Icon
                    icon="solar:arrow-right-up-linear"
                    className="size-3"
                    aria-hidden
                  />
                </a>
              ) : null
            }
          >
            <Input
              id="detector-key"
              type="password"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder={t("Paste it here")}
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              autoFocus
            />
          </Field>
          <DialogFooter>
            <Button
              type="submit"
              size="sm"
              isLoading={change.isPending}
              disabled={!key.trim()}
            >
              {t("Turn on")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
