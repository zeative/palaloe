"use client";

import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";

/** Comes up over the foot of a form with something to lose; its last child. */
export function SaveBar({
  show,
  saving,
  onDiscard,
}: {
  show: boolean;
  saving: boolean;
  onDiscard: () => void;
}) {
  const canEdit = useCanEdit();
  const visible = (show || saving) && canEdit;
  return (
    <div
      inert={!visible}
      className={cn(
        "pointer-events-none sticky bottom-[calc(var(--tab-bar)+0.75rem)] z-20 mt-6 flex justify-center transition-[opacity,translate] duration-(--duration-base) ease-(--ease-out) md:bottom-4",
        !visible && "translate-y-2 opacity-0",
      )}
    >
      <div className="bg-foreground text-background shadow-elevated pointer-events-auto flex items-center gap-1 rounded-xl py-1.5 pr-1.5 pl-4 text-sm">
        <span className="mr-2">{t("Unsaved")}</span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="hover:bg-background/12 hover:text-background active:bg-background/16"
          disabled={saving}
          onClick={onDiscard}
        >
          {t("Discard")}
        </Button>
        <Button type="submit" variant="secondary" size="xs" isLoading={saving}>
          {t("Save")}
        </Button>
      </div>
    </div>
  );
}
