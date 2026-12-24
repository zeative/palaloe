import { Button } from "@/components/ui/button";
import { Icon } from "@iconify/react";
import { Logo } from "@/components/brand";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="bg-canvas flex min-h-dvh w-full flex-col items-center justify-center px-4 py-12">
      <div className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
        <Logo height={28} className="text-foreground" />
        <section className="bg-card flex w-full flex-col items-center gap-5 rounded-xl border p-8 shadow-sm">
          <span className="text-muted-foreground text-sm font-medium tabular-nums">
            404
          </span>
          <div className="flex flex-col gap-1">
            <h1 className="font-display text-h1 font-bold">Page not found</h1>
            <p className="text-muted-foreground text-sm">
              The link may be broken, or the page was moved or removed.
            </p>
          </div>
          <Button asChild className="w-full">
            <Link href="/dashboard">
              <Icon
                icon="lucide:layout-dashboard"
                className="size-4"
                aria-hidden
              />
              Go to dashboard
            </Link>
          </Button>
        </section>
      </div>
    </main>
  );
}
