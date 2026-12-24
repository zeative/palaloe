import Link from "next/link";
import { AppIcon } from "@/components/brand";
import { REPOSITORY } from "@/constants/brand";
import { operator } from "@/server/operator";

/** The page around every form you see before signing in. */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="bg-canvas flex min-h-dvh w-full flex-col items-center justify-center px-4 py-12">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-5 text-center">
          <AppIcon size={48} />
          <div className="flex flex-col gap-1">
            <h1 className="font-display text-h1 font-bold">{title}</h1>
            <p className="text-muted-foreground text-sm">{description}</p>
          </div>
        </div>
        <section className="bg-card shadow-card rounded-xl border p-6">
          {children}
        </section>
        <p className="text-muted-foreground flex justify-center gap-4 text-xs">
          {footer}
          {operator() ? (
            <Link
              href="/privacy-policy"
              className="hover:text-foreground underline underline-offset-4"
            >
              Privacy policy
            </Link>
          ) : null}
          <a
            href={REPOSITORY}
            className="hover:text-foreground underline underline-offset-4"
          >
            Source code
          </a>
        </p>
      </div>
    </main>
  );
}
