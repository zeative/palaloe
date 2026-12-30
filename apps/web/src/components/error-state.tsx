"use client";

import { Icon } from "@/components/icon";

import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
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
  title = t("Something went wrong"),
  description = t("Check your connection and try again."),
  onRetry,
  retryLabel = t("Retry"),
  details,
  className,
}: ErrorStateProps) {
  const showDetails = details != null && process.env.NODE_ENV !== "production";

  return (
    <div
      className={cn(
        "flex flex-1 flex-col items-center justify-center px-6 py-14 text-center",
        className,
      )}
    >
      <Icon
        icon="solar:danger-circle-bold-duotone"
        className="text-destructive size-9"
        aria-hidden
      />
      <h3 className="mt-3 text-sm font-semibold">{title}</h3>
      <p className="text-muted-foreground mt-0.5 max-w-xs text-sm text-balance">
        {description}
      </p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
          {retryLabel}
        </Button>
      ) : null}
      {showDetails ? (
        <details className="mt-4 max-w-xl text-left">
          <summary className="text-muted-foreground cursor-pointer text-xs">
            {t("Details")}
          </summary>
          <pre className="mt-2 text-xs whitespace-pre-wrap">
            {String(details)}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

export { ErrorState };
