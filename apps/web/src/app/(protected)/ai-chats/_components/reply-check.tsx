"use client";

import type { TReplyCheck, TWhenSilent } from "@palaloe/contracts";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { OutLink } from "@/components/out-link";
import { Section } from "@/components/page";
import {
  DOCS,
  ServiceFields,
  type TTypedKey,
  Tried,
  hostOf,
} from "@/components/service";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { inWords, said, t } from "@/i18n";
import {
  useReplyCheck,
  useReplyCheckActions,
  useTryReplyCheck,
} from "@/services/own-tools";
import { CanEditProvider, useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";

const WHEN_SILENT = inWords((): { value: TWhenSilent; label: string }[] => [
  { value: "hand", label: t("Hand to the team") },
  { value: "send", label: t("Send anyway") },
]);

/** The company's own say on what the AI writes, before a customer reads it. */
export function ReplyCheck() {
  const mayConnect = useMay()("connections", "edit");
  const { data } = useReplyCheck();
  const { turn, remove } = useReplyCheckActions();
  const [isEditing, setIsEditing] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const isOn = turn.isPending ? turn.variables : !!data?.isOn;
  // Nothing there, and nothing they could do about it.
  if (data === null && !mayConnect) return null;
  return (
    <CanEditProvider value={mayConnect}>
      <Section id="reply-check" title={t("Reply check")}>
        {data === undefined ? (
          <Skeleton className="h-9 w-full" />
        ) : data === null ? (
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => setIsEditing(true)}
          >
            <Icon icon="solar:add-linear" aria-hidden />
            {t("Add a check")}
          </Button>
        ) : (
          <div className="group/row flex min-h-9 items-center gap-3">
            <button
              type="button"
              disabled={!mayConnect}
              onClick={() => setIsEditing(true)}
              className={cn(
                "focus-visible:ring-ring/50 flex min-w-0 flex-1 flex-col rounded text-left text-sm focus-visible:ring-2 focus-visible:outline-none",
                !isOn && "opacity-50",
              )}
            >
              <span className="truncate">{hostOf(data.url)}</span>
              {data.problem ? (
                <span
                  className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs"
                  title={said(data.problem)}
                >
                  <StatusGlyph shape="failed" className="size-3.5" />
                  <span className="truncate">{said(data.problem)}</span>
                </span>
              ) : null}
            </button>
            <RowMenu label={t("More for the reply check")}>
              <DropdownMenuItem onSelect={() => setIsEditing(true)}>
                <Icon icon="solar:pen-linear" className="size-4" aria-hidden />
                {t("Change")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => setIsRemoving(true)}
              >
                <Icon
                  icon="solar:trash-bin-minimalistic-linear"
                  className="size-4"
                  aria-hidden
                />
                {t("Delete")}
              </DropdownMenuItem>
            </RowMenu>
            <Switch
              aria-label={t("Reply check")}
              checked={isOn}
              disabled={!mayConnect || turn.isPending}
              onCheckedChange={(next) => turn.mutate(next)}
            />
          </div>
        )}
      </Section>
      {isEditing ? (
        <CheckDialog check={data ?? null} onClose={() => setIsEditing(false)} />
      ) : null}
      <ConfirmDialog
        open={isRemoving}
        onOpenChange={setIsRemoving}
        title={t("Delete the reply check?")}
        description={t("The AI's replies go out as it writes them.")}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() =>
          remove.mutate(undefined, { onSettled: () => setIsRemoving(false) })
        }
      />
    </CanEditProvider>
  );
}

function CheckDialog({
  check,
  onClose,
}: {
  check: TReplyCheck | null;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(check?.url ?? "");
  const [key, setKey] = useState<TTypedKey>(undefined);
  const [whenSilent, setWhenSilent] = useState<TWhenSilent>(
    check?.whenSilent ?? "hand",
  );
  const { save } = useReplyCheckActions();
  const attempt = useTryReplyCheck();
  const request = {
    url: url.trim(),
    ...(key === undefined ? {} : { key }),
    whenSilent,
    isOn: check?.isOn ?? true,
  };
  const errors = save.error?.errors ?? [];
  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader className="flex-row items-center gap-3 pr-8">
          <DialogTitle className="flex-1">{t("Reply check")}</DialogTitle>
          <OutLink href={`${DOCS}/custom-logic.md#a-check-on-every-reply`}>
            {t("Guide")}
          </OutLink>
        </DialogHeader>
        <form
          noValidate
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(request, { onSuccess: onClose });
          }}
        >
          <ServiceFields
            id="check"
            url={url}
            onUrl={setUrl}
            typedKey={key}
            onKey={setKey}
            hasKey={check?.hasKey ?? false}
            errors={errors}
            autoFocus={!check}
          />
          <Field
            label={t("Without an answer in 8 seconds")}
            hint={t("Calls are not checked.")}
          >
            <Segmented
              wide
              label={t("Without an answer in 8 seconds")}
              options={WHEN_SILENT()}
              value={whenSilent}
              onChange={setWhenSilent}
            />
          </Field>
          {attempt.error || (save.error && errors.length === 0) ? (
            <p role="alert" className="text-destructive text-xs">
              {(attempt.error ?? save.error)?.message}
            </p>
          ) : attempt.data && !attempt.isPending ? (
            <Tried result={attempt.data} />
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!url.trim()}
              isLoading={attempt.isPending}
              onClick={() =>
                attempt.mutate({
                  check: request,
                  reply: t("Hi! Thanks for writing to us."),
                })
              }
            >
              {t("Try it")}
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={!url.trim()}
              isLoading={save.isPending}
            >
              {t("Save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
