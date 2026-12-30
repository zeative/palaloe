"use client";

import type { TBrandPicture } from "@palaloe/contracts";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import { brandPicture } from "@/utils/picture-file";

/**
 * Where a picture of theirs goes, looking the way it will: press it or drop one
 * on it, and the corner takes it out again.
 */
export function PictureSlot({
  picture,
  label,
  caption,
  value,
  onChange,
  children,
  className,
}: {
  picture: TBrandPicture;
  label: string;
  /** Said under it as well, where there are several. */
  caption?: string;
  value: string | null;
  onChange: (value: string | null) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const take = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange(await brandPicture(picture, file));
    } catch (error) {
      toast.error((error as Error).message);
    }
  };
  return (
    <div className="flex w-fit flex-col items-center gap-2">
      <div className="group/slot relative">
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void take(event.dataTransfer.files[0]);
          }}
          aria-label={
            value
              ? t("Replace: {name}", { name: label })
              : t("Choose: {name}", { name: label })
          }
          className={cn(
            "border-input hover:border-subtle-foreground/60 focus-visible:ring-ring/50 grid place-items-center overflow-hidden rounded-2xl border transition-colors focus-visible:ring-2 focus-visible:outline-none",
            !value && "border-dashed",
            className,
            dragging && "border-foreground",
          )}
        >
          {children}
        </button>
        <button
          type="button"
          onClick={() => (value ? onChange(null) : input.current?.click())}
          aria-label={value ? t("Remove: {name}", { name: label }) : undefined}
          aria-hidden={!value}
          tabIndex={value ? undefined : -1}
          title={value ? t("Remove") : t("Upload")}
          className="bg-background text-muted-foreground hover:text-foreground shadow-elevated focus-visible:ring-ring/50 touch:size-8 absolute -top-2 -right-2 grid size-6 place-items-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
        >
          <Icon
            icon={
              value ? "solar:close-linear" : "solar:upload-minimalistic-linear"
            }
            className="size-3.5"
            aria-hidden
          />
        </button>
      </div>
      {caption ? (
        <span className="text-muted-foreground text-xs">{caption}</span>
      ) : null}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void take(file);
        }}
      />
    </div>
  );
}
