import Link from "next/link";
import { Icon } from "@/components/icon";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";

/** A label, and beside it something to press: every one starts at the same line. */
export const Fact = ({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) => (
  <div
    className={cn(
      "grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-x-1 text-sm",
      className,
    )}
  >
    <dt
      title={label}
      className="text-muted-foreground touch:h-10 flex h-7 items-center"
    >
      <span className="truncate">{label}</span>
    </dt>
    <dd className="touch:min-h-10 -mr-2 flex min-h-7 min-w-0 items-center">
      {children}
    </dd>
  </div>
);

/** What a value looks like where it can be pressed to change it. */
export const VALUE =
  "touch:h-10 h-7 max-w-full min-w-0 rounded-md px-2 text-sm transition-colors focus-visible:ring-ring/50 focus-visible:ring-2 focus-visible:outline-none";
export const PRESS = "hover:bg-accent data-[state=open]:bg-accent";

/** To the page of what stands beside it. */
export const OpenRecord = ({ href }: { href: string }) => (
  <Link
    href={href}
    prefetch={false}
    aria-label={t("Open")}
    className="text-subtle-foreground hover:text-foreground focus-visible:ring-ring/50 touch:size-10 grid size-7 shrink-0 place-items-center rounded-md focus-visible:ring-2 focus-visible:outline-none"
  >
    <Icon icon="solar:arrow-right-up-linear" className="size-3.5" aria-hidden />
  </Link>
);
