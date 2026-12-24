"use client";

// Registers the channel logos before anything renders one.
import "@/components/brand/brand-icons";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "sonner";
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
        <Toaster position="top-center" richColors />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
