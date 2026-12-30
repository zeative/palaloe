import { Icon } from "@/components/icon";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";

function Spinner({ className }: { className?: string }) {
  return (
    <Icon
      icon="solar:loader-linear"
      role="status"
      aria-label={t("Loading")}
      className={cn("size-4 animate-spin", className)}
    />
  );
}

export { Spinner };
