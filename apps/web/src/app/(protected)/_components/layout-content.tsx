"use client";

import { cn } from "@/utils/classname";
import { usePathname } from "next/navigation";
import * as React from "react";
import { isFullBleedRoute } from "../_constants/nav";

export function LayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isFullBleed = isFullBleedRoute(pathname);

  return (
    <section
      className={cn(
        "bg-canvas flex max-w-full min-w-0 flex-1 flex-col overflow-x-clip",
        isFullBleed && "bg-background",
      )}
    >
      {isFullBleed ? (
        <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
          {children}
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-6 sm:px-8 sm:py-8 md:px-12 md:py-10">
          {children}
        </div>
      )}
    </section>
  );
}
