"use client";

import { Icon } from "@/components/icon";
import { REPOSITORY } from "@/constants/brand";
import { useSite } from "@/stores/site";
import { cn } from "@/utils/classname";

/** "842", "1.2k", "34k". */
export const shortCount = (count: number) =>
  count < 1000
    ? String(count)
    : `${(count / 1000).toFixed(count < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;

/**
 * That this is open source, and how many liked it enough to say so. An owner can
 * leave it out (Appearance): the source code stays in the menu.
 */
export function GithubStar({ className }: { className?: string }) {
  const { stars, shown } = useSite();
  if (!shown.showGithub) return null;
  return (
    <a
      href={REPOSITORY}
      target="_blank"
      rel="noreferrer"
      aria-label={
        stars === null
          ? "Open source on GitHub"
          : `Open source on GitHub, ${stars} stars`
      }
      className={cn(
        "border-input hover:border-subtle-foreground/50 focus-visible:ring-ring/50 inline-flex h-8 shrink-0 items-center gap-2 rounded-full border pr-3 pl-2.5 text-sm font-medium transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none",
        className,
      )}
    >
      <Icon icon="tabler:brand-github-filled" className="size-4" aria-hidden />
      <span className="flex items-center gap-1">
        <Icon
          icon="solar:star-bold"
          className="size-3 text-[#e3a008]"
          aria-hidden
        />
        <span className="tabular-nums">
          {stars === null ? "Star" : shortCount(stars)}
        </span>
      </span>
    </a>
  );
}
