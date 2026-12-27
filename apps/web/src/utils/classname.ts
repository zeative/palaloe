import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The tokens of globals.css, or `text-h2` would be taken for a colour. */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["2xs", "display", "h1", "h2", "h3", "body", "caption"],
      shadow: ["card", "ink", "key", "well", "lift", "elevated"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}
