"use client";

import { AlertCircleIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/utils/classname";

type ErrorStateProps = {
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  details?: unknown;
  className?: string;
};

function ErrorState({
  title = "Something went wrong",
  description = "This didn't load. Check your connection and try again.",
  onRetry,
  retryLabel = "Retry",
  details,
  className,
}: ErrorStateProps) {
  const showDetails = details != null && process.env.NODE_ENV !== "production";

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-12 text-center",
        className,
      )}
    >
      <AlertCircleIcon
        className="text-destructive size-10"
        aria-hidden="true"
      />
      <h3
        className="font-semibold"
        style={{
          fontSize: "var(--text-h3)",
          lineHeight: "var(--text-h3--line-height)",
        }}
      >
        {title}
      </h3>
      <p
        className="text-muted-foreground max-w-md"
        style={{
          fontSize: "var(--text-body)",
          lineHeight: "var(--text-body--line-height)",
        }}
      >
        {description}
      </p>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry} className="mt-1">
          {retryLabel}
        </Button>
      ) : null}
      {showDetails ? (
        <details className="mt-4 max-w-xl text-left">
          <summary
            className="text-muted-foreground cursor-pointer"
            style={{
              fontSize: "var(--text-caption)",
              lineHeight: "var(--text-caption--line-height)",
            }}
          >
            Details
          </summary>
          <pre
            className="mt-2 whitespace-pre-wrap"
            style={{
              fontSize: "var(--text-caption)",
              lineHeight: "var(--text-caption--line-height)",
            }}
          >
            {String(details)}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

export { ErrorState };
