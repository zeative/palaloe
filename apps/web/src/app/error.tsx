"use client";

import { AppIcon } from "@/components/brand";
import { Button } from "@/components/ui/button";

/** Shown instead of a page that could not be drawn, most often without the API. */
export default function ErrorPage() {
  return (
    <main className="bg-canvas flex min-h-dvh flex-col items-center justify-center gap-5 px-4 text-center">
      <AppIcon size={48} />
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-h1 font-bold">
          This page didn&apos;t load
        </h1>
        <p className="text-muted-foreground text-sm">
          The server may be restarting. Wait a moment and try again.
        </p>
      </div>
      {/* What failed ran on the server, so only a new request runs it again. */}
      <Button onClick={() => window.location.reload()}>Try again</Button>
    </main>
  );
}
