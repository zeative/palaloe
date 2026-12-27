import { clsx } from "clsx";

const LOOK = {
  /** On the ground, whatever its colour. */
  ground: "bg-on-ground text-ground hover:bg-on-ground/88",
  outline:
    "text-on-ground shadow-[inset_0_0_0_1.5px_currentcolor] hover:bg-on-ground/8",
};

/** A link that looks like what it is: the thing to do next. */
export function ButtonLink({
  look,
  className,
  ...props
}: React.ComponentProps<"a"> & { look: keyof typeof LOOK }) {
  return (
    <a
      className={clsx(
        "inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold whitespace-nowrap transition-colors duration-150",
        LOOK[look],
        className,
      )}
      {...props}
    />
  );
}
