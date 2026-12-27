import { cn } from "@/utils/classname";

const HUES = [44, 204, 146, 266, 12, 176, 326, 84];

/** The same agent always gets the same colour. */
function hueOf(seed: string) {
  let hash = 0x811c9dc5;
  for (const char of seed)
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return HUES[hash % HUES.length]!;
}

/**
 * An AI agent's face: the bubble of the logo with a pair of eyes. Open while
 * it answers, asleep while it is off, so a list says it without a word.
 */
export function AgentFace({
  seed,
  on = true,
  size = 32,
  className,
}: {
  /** What stays the same when it is renamed: its id. */
  seed: string;
  on?: boolean;
  size?: number;
  className?: string;
}) {
  const hue = hueOf(seed);
  return (
    <svg
      viewBox="2 2 36 36"
      width={size}
      height={size}
      aria-hidden
      className={cn("shrink-0", className)}
    >
      <path
        className={cn(
          "transition-[fill] duration-(--duration-slow)",
          !on && "fill-input",
        )}
        style={on ? { fill: `hsl(${hue} 64% 82%)` } : undefined}
        d="M20 2a18 18 0 1 1 0 36H6.5A4.500 4.500 0 0 1 2 33.500V20A18 18 0 0 1 20 2Z"
      />
      {on ? (
        <g fill="#1a1a19">
          <rect x="13.700" y="14.500" width="3.900" height="9.200" rx="1.950" />
          <rect x="23.200" y="14.500" width="3.900" height="9.200" rx="1.950" />
        </g>
      ) : (
        <path
          d="M12.700 20.300q2.500 2.700 5 0M22.700 20.300q2.500 2.700 5 0"
          fill="none"
          className="stroke-subtle-foreground"
          strokeWidth="2.100"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
