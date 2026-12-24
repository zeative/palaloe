import Link from "next/link";
import { Icon } from "@iconify/react";

// The one way back to a parent list from a child page (detail, create, edit), placed above the PageHeader title.
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex w-fit items-center gap-1 rounded text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
    >
      <Icon icon="lucide:arrow-left" className="size-4" aria-hidden />
      {label}
    </Link>
  );
}
