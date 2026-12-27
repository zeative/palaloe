"use client";

import Link from "next/link";
import { Notice } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useOnboarding } from "@/services/onboarding";

/** True once the AI is known to have no model, so nothing flashes before. */
export const useAiOff = () => useOnboarding().data?.ai.key === false;

/** On every AI page: why nothing here answers anyone yet, and the way on. */
export function AiOffNotice() {
  if (!useAiOff()) return null;
  return (
    <Notice
      tone="brand"
      action={
        <Button asChild variant="outline" size="xs">
          <Link href="/ai-configuration">Connect a provider</Link>
        </Button>
      }
    >
      <span className="font-semibold">The AI is off.</span>{" "}
      <span className="text-muted-foreground">It needs a model to run on.</span>
    </Notice>
  );
}
