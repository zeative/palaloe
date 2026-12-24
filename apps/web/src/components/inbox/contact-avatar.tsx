"use client";

import { Icon } from "@iconify/react";
import { useState } from "react";
import { cn } from "@/utils/classname";

/** The same name always gets the same colour. */
function hueOf(name: string) {
  let hash = 0x811c9dc5; // FNV-1a: close names still land far apart.
  for (const char of name)
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return hash % 360;
}

/** "Rina Wulandari" → "RW", "kopi.senja" → "KS", a bare phone number → "". */
function initialsOf(name: string) {
  return name
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0].toUpperCase())
    .join("");
}

/** A customer's picture, or their initials on a pastel of a stable hue. */
export function ContactAvatar({
  name,
  src,
  size = 32,
  className,
}: {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  // Stored pictures can expire; fall back to the initials instead of a broken image.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const initials = initialsOf(name);
  const showImage = !!src && src !== failedSrc;

  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold select-none",
        "bg-[hsl(var(--hue)_55%_93%)] text-[hsl(var(--hue)_38%_34%)] dark:bg-[hsl(var(--hue)_22%_23%)] dark:text-[hsl(var(--hue)_55%_80%)]",
        className,
      )}
      style={
        {
          "--hue": hueOf(name),
          width: size,
          height: size,
          fontSize: Math.max(10, Math.round(size * 0.35)),
        } as React.CSSProperties
      }
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          className="size-full object-cover"
          onError={() => setFailedSrc(src)}
        />
      ) : initials ? (
        initials
      ) : (
        <Icon icon="lucide:user-round" className="size-[55%]" />
      )}
    </span>
  );
}
