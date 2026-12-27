import { DOCS, REPOSITORY } from "@/lib/links";
import { ButtonLink } from "./button";
import { Copy } from "./copy";
import { Icon } from "./icon";

const COMMANDS: { run: string; note?: string }[] = [
  { run: `git clone ${REPOSITORY}` },
  { run: "cd palaloe" },
  { run: "cp .env.example .env", note: "fill in a database password" },
  { run: "docker compose up -d --build" },
  { run: "docker compose logs api", note: "has the link to your account" },
];

const FACTS = [
  ["Light", "About 200 MB of memory for all of it, at rest."],
  ["Yours", "Chats and contacts stay on your server."],
  ["Open", "AGPL-3.0. Read it, change it, share it."],
] as const;

export function Host() {
  return (
    <section
      id="host"
      className="wrap text-on-ground pt-28 pb-24 md:pt-44 md:pb-36"
    >
      <h2 className="type-hero max-w-[10ch]">Run it on your own server</h2>
      <div className="mt-12 grid grid-cols-1 items-start gap-x-16 gap-y-12 md:mt-16 lg:grid-cols-[1fr_22rem]">
        <div className="shadow-window rounded-[1.25rem] bg-[#141416] text-[#ededef]">
          <div className="flex items-center justify-between py-2 pr-2 pl-5">
            <p className="text-sm text-[#a1a1a9]">With Docker</p>
            <Copy text={COMMANDS.map(({ run }) => run).join("\n")} />
          </div>
          <pre className="px-5 pb-6 font-mono text-[0.8125rem] leading-[1.7] break-words whitespace-pre-wrap sm:text-[0.9375rem] sm:leading-[1.9]">
            <code>
              {COMMANDS.map(({ run, note }) => (
                <span
                  key={run}
                  className="block max-sm:mb-1.5 max-sm:pl-4 max-sm:-indent-4"
                >
                  {run}
                  {note ? (
                    <span className="text-[#a1a1a9] max-sm:block">{`  # ${note}`}</span>
                  ) : null}
                </span>
              ))}
            </code>
          </pre>
        </div>
        <div>
          <dl className="flex flex-col gap-5">
            {FACTS.map(([name, text]) => (
              <div key={name}>
                <dt className="type-part">{name}</dt>
                <dd className="mt-1">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div className="mt-12 flex flex-wrap gap-3">
        <ButtonLink look="ground" href={REPOSITORY}>
          <Icon name="tabler:brand-github" />
          Get it on GitHub
        </ButtonLink>
        <ButtonLink look="outline" href={DOCS.hosting}>
          Read the guide
        </ButtonLink>
      </div>
      <div className="mt-20 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-[1.25rem] bg-[#141416] px-6 py-7 text-[#ededef] md:mt-28 md:px-10 md:py-9">
        <h3 className="type-section text-[clamp(1.5rem,3.4vw,2.25rem)]!">
          Palaloe Enterprise
        </h3>
        <span className="rounded-full border border-white/25 px-4 py-1.5 text-[0.9375rem] font-medium">
          Coming soon
        </span>
      </div>
    </section>
  );
}
