/** An icon on the rail. A low window makes them lower before the rail scrolls. */
export const RAIL_BUTTON =
  "relative grid touch:min-h-8 h-9 min-h-7 w-9 place-items-center rounded-lg text-muted-foreground transition-[color,background-color,box-shadow] duration-(--duration-fast) hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring/50 focus-visible:outline-none";

/** A platform's own colours are loud, and there are several of them in a column. */
export const SOFT_LOGO =
  "opacity-80 group-hover/rail:opacity-100 dark:opacity-100 dark:brightness-105 dark:saturate-75";

/** Where you are. */
export const RAIL_HERE =
  "bg-background text-foreground shadow-lift hover:bg-background dark:bg-sidebar-accent";
