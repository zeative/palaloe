import Link from "next/link";
import { AppMark } from "@/components/app-mark";
import { GithubStar } from "@/components/github-star";
import { operator } from "@/server/operator";

/** The page around every form you see before signing in. */
export async function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="bg-rail relative flex min-h-dvh w-full flex-col items-center justify-center px-4 py-12">
      <GithubStar className="bg-background absolute top-4 right-4" />
      <section className="bg-card shadow-elevated flex w-full max-w-[22rem] flex-col gap-6 rounded-2xl p-7">
        <header className="flex flex-col gap-4">
          <AppMark size={36} className="self-start" />
          <div className="flex flex-col gap-0.5">
            <h1 className="font-display text-xl font-bold tracking-[-0.02em]">
              {title}
            </h1>
            {description ? (
              <p className="text-muted-foreground text-sm">{description}</p>
            ) : null}
          </div>
        </header>
        {children}
      </section>
      <p className="text-muted-foreground [&_a:hover]:text-foreground touch:gap-8 touch:text-sm [&_a]:touch:py-3 mt-6 flex justify-center gap-5 text-xs">
        {footer}
        {(await operator()) ? (
          <Link href="/privacy-policy">Privacy policy</Link>
        ) : null}
      </p>
    </main>
  );
}
