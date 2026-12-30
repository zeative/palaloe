import { Icon } from "@/components/icon";
import { t } from "@/i18n";

/** A page on another site, by the names it has there. */
export function OutLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="tap text-foreground group/out focus-visible:ring-ring/50 flex min-w-0 items-center gap-1 rounded text-xs font-medium focus-visible:ring-2 focus-visible:outline-none"
    >
      <span className="decoration-subtle-foreground/50 group-hover/out:decoration-foreground truncate underline underline-offset-4 transition-colors">
        {children}
      </span>
      <Icon
        icon="solar:arrow-right-up-linear"
        className="size-3 shrink-0"
        aria-hidden
      />
      <span className="sr-only">, {t("opens in a new tab")}</span>
    </a>
  );
}
