"use client";

import { Icon } from "@/components/icon";
import { REPOSITORY } from "@/constants/brand";
import { t } from "@/i18n";
import { useSite } from "@/stores/site";
import { cn } from "@/utils/classname";

/** "842", "1.2k", "34k". */
const shortCount = (count: number) =>
  count < 1000
    ? String(count)
    : `${(count / 1000).toFixed(count < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;

/** "1 star", "842 stars", "1.2k stars". */
export const starsOf = (count: number) =>
  count === 1 ? t("1 star") : t("{count} stars", { count: shortCount(count) });

/**
 * That this is open source, and how many liked it enough to say so. An owner can
 * leave it out (Appearance), along with "Source code" in the menus.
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
          ? t("Open source on GitHub")
          : t("Open source on GitHub, {stars}", { stars: starsOf(stars) })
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
          {stars === null ? t("Star") : shortCount(stars)}
        </span>
      </span>
    </a>
  );
}
