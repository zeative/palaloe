import { clsx } from "clsx";
import { asset } from "@/lib/links";

/**
 * A screenshot of the app, from scripts/shots.mjs: in the theme of the page,
 * and on a phone the app as it is on a phone. Browsers skip the one that is
 * not displayed, because it is lazy.
 */
export function Shot({
  name,
  alt,
  className,
}: {
  name: string;
  alt: string;
  className?: string;
}) {
  return (["light", "dark"] as const).map((theme) => (
    <picture
      key={theme}
      className={theme === "light" ? "dark:hidden" : "hidden dark:block"}
    >
      <source
        media="(max-width: 47.99rem)"
        srcSet={asset(`/shots/${name}-phone-${theme}.avif`)}
        width={780}
        height={1280}
      />
      <img
        src={asset(`/shots/${name}-${theme}-1440.avif`)}
        srcSet={`${asset(`/shots/${name}-${theme}-1440.avif`)} 1440w, ${asset(`/shots/${name}-${theme}.avif`)} 2880w`}
        sizes="(min-width: 80rem) 77.5rem, calc(100vw - 5rem)"
        width={2880}
        height={1640}
        loading="lazy"
        decoding="async"
        alt={alt}
        className={clsx("block h-auto w-full", className)}
      />
    </picture>
  ));
}
