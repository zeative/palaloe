import { Icon } from "@/components/icon";
import { cn } from "@/utils/classname";

/**
 * Where something stands. The shape says it as much as the colour: a dashed
 * ring has not started, an open one is on its way, a full one is done.
 */
export type TStatusShape =
  "draft" | "waiting" | "running" | "paused" | "done" | "failed" | "off";
export type TStatusTone =
  "neutral" | "success" | "warning" | "info" | "danger" | "brand";

const TONE: Record<TStatusTone, string> = {
  neutral: "text-subtle-foreground",
  success: "text-success",
  warning: "text-warning",
  info: "text-info",
  danger: "text-destructive",
  brand: "text-brand-text",
};

/** What each shape means when nothing more is said. */
const SHAPE_TONE: Record<TStatusShape, TStatusTone> = {
  draft: "neutral",
  waiting: "info",
  running: "brand",
  paused: "warning",
  done: "success",
  failed: "danger",
  off: "neutral",
};

const GLYPH: Record<TStatusShape, string> = {
  draft: "solar:circle-dashed-linear",
  waiting: "solar:clock-circle-linear",
  running: "solar:loader-linear",
  paused: "solar:pause-circle-bold",
  done: "solar:check-circle-bold",
  failed: "solar:close-circle-bold",
  off: "solar:forbidden-circle-linear",
};

export function StatusGlyph({
  shape,
  tone = SHAPE_TONE[shape],
  still,
  className,
}: {
  shape: TStatusShape;
  tone?: TStatusTone;
  /** As a sign for the status, not of something under way. */
  still?: boolean;
  className?: string;
}) {
  return (
    <Icon
      icon={GLYPH[shape]}
      aria-hidden
      className={cn(
        "size-4 shrink-0",
        TONE[tone],
        shape === "running" && !still && "motion-safe:animate-spin",
        className,
      )}
    />
  );
}

/** The glyph and its word, on the line. Words keep the text colour. */
export function Status({
  shape,
  tone,
  children,
  className,
}: {
  shape: TStatusShape;
  tone?: TStatusTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex w-fit items-center gap-1.5 text-sm whitespace-nowrap",
        className,
      )}
    >
      <StatusGlyph shape={shape} tone={tone} />
      {children}
    </span>
  );
}
