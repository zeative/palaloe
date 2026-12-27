"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "sonner";
import { StatusGlyph } from "@/components/status";
import { Touch } from "@/components/touch";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { TApiError } from "@/utils/api";

/** The live socket keeps the inbox fresh, so nothing refetches on focus. */
const createClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        // The server answered: asking again will not change its mind.
        retry: (failures, error) => {
          const { status } = error as unknown as TApiError;
          return failures < 3 && (!status || status >= 500);
        },
      },
    },
  });

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(createClient);
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        {children}
        <Touch />
        <Toaster
          position="bottom-center"
          gap={8}
          mobileOffset={{ bottom: "calc(var(--tab-bar) + 0.75rem)" }}
          icons={{
            success: <StatusGlyph shape="done" className="size-4" />,
            error: <StatusGlyph shape="failed" className="size-4" />,
          }}
          toastOptions={{
            className:
              "font-sans! w-fit! max-w-(--width)! mx-auto! inset-x-0! gap-2.5! rounded-xl! border-0! bg-popover! px-3.5! py-2.5! text-sm! text-popover-foreground! shadow-elevated!",
          }}
        />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
