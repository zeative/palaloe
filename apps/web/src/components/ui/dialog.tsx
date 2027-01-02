"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as React from "react";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import { focusOnOpen } from "@/utils/touch";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";

function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger(
  props: React.ComponentProps<typeof DialogPrimitive.Trigger>,
) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal(
  props: React.ComponentProps<typeof DialogPrimitive.Portal>,
) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose(
  props: React.ComponentProps<typeof DialogPrimitive.Close>,
) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 max-h-screen overflow-y-auto bg-black/30 md:grid md:place-items-center dark:bg-black/60",
        className,
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  overlayClassName,
  children,
  showCloseButton = true,
  rises = true,
  onOpenAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  overlayClassName?: string;
  showCloseButton?: boolean;
  /** On a phone it comes up from the bottom. Off for one that fills the screen. */
  rises?: boolean;
}) {
  return (
    <DialogPortal>
      <DialogOverlay className={overlayClassName ?? ""}>
        <DialogPrimitive.Content
          data-rises={rises ? "" : undefined}
          onOpenAutoFocus={focusOnOpen(onOpenAutoFocus)}
          className={cn(
            "bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 shadow-elevated z-50 grid w-full max-w-lg grid-cols-1 gap-4 p-5 wrap-break-word duration-200 max-md:pt-6 md:relative md:my-8 md:rounded-2xl",
            className,
          )}
          {...props}
        >
          {children}
          {showCloseButton && (
            <DialogPrimitive.Close className="touch:size-10 touch:top-3 touch:right-2.5 text-subtle-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/50 absolute top-3.5 right-3.5 inline-flex size-7 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none">
              <Icon icon="solar:close-linear" className="size-4" aria-hidden />
              <span className="sr-only">{t("Close")}</span>
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </DialogOverlay>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1 pr-8 pb-2 text-left", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 pt-2 max-md:*:data-[slot=button]:h-11 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

/** Beside what saves it. A phone has the pull down and the cross for it. */
function DialogCancel(
  props: Pick<React.ComponentProps<"button">, "onClick" | "disabled">,
) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="max-md:hidden"
      {...props}
    >
      {t("Cancel")}
    </Button>
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-h2 font-semibold", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogCancel,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
