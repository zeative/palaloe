"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icon";

export function Copy({ text }: { text: string }) {
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [isCopied]);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setIsCopied(true);
      }}
      className="flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-[#ededef] transition-colors duration-150 hover:bg-white/10"
    >
      <Icon
        name={isCopied ? "solar:check-linear" : "solar:copy-linear"}
        className="size-4"
      />
      <span aria-live="polite">{isCopied ? "Copied" : "Copy"}</span>
    </button>
  );
}
