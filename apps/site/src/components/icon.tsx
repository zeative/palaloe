import { clsx } from "clsx";
import icons from "./icons.json";

const idOf = (name: string) => `i-${name.replace(":", "-")}`;

/**
 * An icon by its Iconify name. The drawings are in the page once
 * (`IconSprite`), so nothing is fetched and none of them is in the scripts;
 * `bun scripts/icons.mjs` collects a new one.
 */
export function Icon({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <svg aria-hidden className={clsx("shrink-0", className ?? "size-5")}>
      <use href={`#${idOf(name)}`} />
    </svg>
  );
}

/** Every drawing, once, for `Icon` to point at. */
export function IconSprite() {
  return (
    <svg
      aria-hidden
      width="0"
      height="0"
      className="absolute"
      dangerouslySetInnerHTML={{
        __html: Object.entries(icons)
          .map(
            ([name, { width, height, body }]) =>
              `<symbol id="${idOf(name)}" viewBox="0 0 ${width} ${height}">${body}</symbol>`,
          )
          .join(""),
      }}
    />
  );
}
