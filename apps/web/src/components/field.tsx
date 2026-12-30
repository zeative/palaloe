import { Icon } from "@/components/icon";
import { Label } from "@/components/ui/label";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";

/** A label, its control, and only what has to be said about it. */
export function Field({
  id,
  label,
  hideLabel,
  optional,
  hint,
  error,
  counter,
  action,
  children,
  className,
}: {
  id?: string;
  label: React.ReactNode;
  /** The section's own title says it already. */
  hideLabel?: boolean;
  optional?: boolean;
  hint?: React.ReactNode;
  error?: string;
  /** Shows once there is not much room left. */
  counter?: { value: number; max: number };
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const over = counter ? counter.value > counter.max : false;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <div
        className={cn(
          "flex min-h-5 items-center justify-between gap-2",
          hideLabel && "sr-only",
        )}
      >
        <Label htmlFor={id}>
          {label}
          {optional ? (
            <span className="text-subtle-foreground font-normal">
              {" "}
              {t("optional")}
            </span>
          ) : null}
        </Label>
        {counter && counter.value > counter.max * 0.7 ? (
          <span
            className={cn(
              "text-subtle-foreground text-xs tabular-nums",
              over && "text-destructive font-medium",
            )}
          >
            {counter.value} / {counter.max}
          </span>
        ) : null}
        {action}
      </div>
      {children}
      {error ? (
        <p
          id={id ? `${id}-error` : undefined}
          role="alert"
          className="text-destructive flex items-center gap-1 text-xs"
        >
          <Icon
            icon="solar:danger-circle-linear"
            className="size-3.5 shrink-0"
            aria-hidden
          />
          {error}
        </p>
      ) : hint ? (
        <p className="text-subtle-foreground text-xs">{hint}</p>
      ) : null}
    </div>
  );
}
