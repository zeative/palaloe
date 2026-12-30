"use client";

import { AppMark } from "@/components/app-mark";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

/** Shown instead of a page that could not be drawn, most often without the API. */
export default function ErrorPage() {
  return (
    <main className="bg-rail relative isolate flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <div
        aria-hidden
        className="texture-dots absolute inset-0 -z-10 [mask-image:radial-gradient(26rem_20rem_at_center,black,transparent)]"
      />
      <AppMark size={44} />
      <h1 className="font-display mt-5 text-xl font-bold tracking-[-0.02em]">
        {t("This page didn't load")}
      </h1>
      <p className="text-muted-foreground mt-0.5 text-sm">
        {t("The server may be restarting.")}
      </p>
      {/* What failed ran on the server, so only a new request runs it again. */}
      <Button
        size="sm"
        className="mt-4"
        onClick={() => window.location.reload()}
      >
        {t("Try again")}
      </Button>
    </main>
  );
}
