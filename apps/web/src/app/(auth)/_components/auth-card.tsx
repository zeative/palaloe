import Link from "next/link";
import { AppMark } from "@/components/app-mark";
import { GithubStar } from "@/components/github-star";
import { pictureUrl } from "@/constants/brand";
import { operator } from "@/server/operator";
import { appearance } from "@/server/site";
import { cn } from "@/utils/classname";

/** The page around every form you see before signing in. */
export async function AuthCard({
  title,
  description,
  mark,
  children,
  footer,
}: {
  title: string;
  description?: string;
  /** Instead of the install's own logo. */
  mark?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { signIn } = await appearance();
  return (
    <main
      className="bg-rail relative flex min-h-dvh w-full flex-col items-center justify-center bg-cover bg-center px-4 py-12"
      style={
        signIn
          ? { backgroundImage: `url("${pictureUrl("signIn", signIn)}")` }
          : undefined
      }
    >
      <GithubStar className="bg-background absolute top-4 right-4" />
      <section className="bg-card shadow-elevated flex w-full max-w-[22rem] flex-col gap-6 rounded-2xl p-7">
        <header className="flex flex-col gap-4">
          {mark ?? <AppMark size={36} className="self-start" />}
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
      <p
        className={cn(
          "text-muted-foreground [&_a:hover]:text-foreground touch:gap-8 touch:text-sm [&_a]:touch:py-3 mt-6 flex justify-center gap-5 text-xs empty:hidden",
          // On a picture it needs a ground of its own to be read.
          signIn && "bg-card touch:py-0 touch:px-5 rounded-full px-3.5 py-1.5",
        )}
      >
        {footer}
        {(await operator()) ? (
          <Link href="/privacy-policy">Privacy policy</Link>
        ) : null}
      </p>
    </main>
  );
}
