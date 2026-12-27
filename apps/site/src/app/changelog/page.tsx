import type { Metadata } from "next";
import { type TRelease, parseChangelog } from "@palaloe/contracts/changelog";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { changelog } from "@/lib/changelog";
import { PAGE_URL } from "@/lib/links";

export const metadata: Metadata = {
  title: "Changelog",
  description: "What each version of Palaloe brought.",
  alternates: { canonical: `${PAGE_URL}changelog` },
};

/** What each version brought, newest first: the list the app shows as well. */
export default function ChangelogPage() {
  return (
    <>
      <Header />
      <main>
        <h1 className="type-hero wrap text-on-ground pt-10 pb-14 md:pt-16 md:pb-20">
          Changelog
        </h1>
        <div className="bg-background mx-0 rounded-[1.75rem] py-6 md:mx-3 md:rounded-[2.25rem] md:py-12">
          <ol className="wrap divide-border divide-y">
            {parseChangelog(changelog()).map((release) => (
              <Release key={release.version} release={release} />
            ))}
          </ol>
        </div>
      </main>
      <Footer />
    </>
  );
}

function Release({ release: { version, date, parts } }: { release: TRelease }) {
  return (
    <li
      id={version}
      className="grid scroll-mt-6 gap-x-10 gap-y-8 py-12 md:grid-cols-[13rem_minmax(0,1fr)] md:py-16"
    >
      <div className="self-start md:sticky md:top-10">
        <h2 className="font-display text-[2rem] leading-none font-bold tracking-[-0.04em] tabular-nums">
          {version}
        </h2>
        {date ? (
          <time
            dateTime={date}
            className="text-muted-foreground mt-2.5 block text-[0.9375rem]"
          >
            {new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            })}
          </time>
        ) : null}
      </div>
      <div className="flex max-w-[44rem] flex-col gap-9">
        {parts.map(({ name, items }) => (
          <section key={name} aria-label={`${name} in ${version}`}>
            <h3 className="bg-brand-soft text-brand-text mb-4 inline-block rounded-full px-3 py-1 text-sm font-semibold">
              {name}
            </h3>
            <ul className="flex flex-col gap-3 text-[1.0625rem] leading-7">
              {items.map((item) => (
                <li key={item} className="flex gap-3.5">
                  <span
                    aria-hidden
                    className="bg-brand mt-[0.7rem] size-1.5 shrink-0 rounded-full"
                  />
                  <span className="min-w-0">
                    <Words text={item} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </li>
  );
}

/** Bold and code: all that the changelog uses. */
const Words = ({ text }: { text: string }) =>
  text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) =>
    part.startsWith("**") ? (
      <strong key={i} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : part.startsWith("`") ? (
      <code
        key={i}
        className="bg-muted rounded px-1.5 py-0.5 font-mono text-[0.85em]"
      >
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
