import { DOCS, REPOSITORY, asset } from "@/lib/links";
import { Logo } from "./brand";

const LINKS = [
  [REPOSITORY, "GitHub"],
  [asset("/changelog"), "Changelog"],
  [DOCS.hosting, "Self-hosting"],
  [DOCS.channels, "Connecting channels"],
  [DOCS.store, "Connecting your store"],
  [DOCS.contributing, "Contributing"],
  [DOCS.security, "Security"],
  [DOCS.licence, "Licence"],
] as const;

export function Footer() {
  return (
    <footer className="wrap text-on-ground pb-12">
      <div className="flex flex-col gap-8 pt-14 md:flex-row md:items-center md:justify-between md:pt-16">
        <Logo height={24} />
        <ul className="flex flex-wrap gap-x-6 gap-y-3 text-[0.9375rem] font-medium">
          {LINKS.map(([href, name]) => (
            <li key={href}>
              <a
                href={href}
                className="rounded-sm underline-offset-4 hover:underline"
              >
                {name}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-8 flex items-center gap-2.5 text-[0.9375rem] font-medium">
        <span
          aria-hidden
          className="flex h-4 w-6 flex-col overflow-hidden rounded-[3px] shadow-[0_0_0_1px_rgb(0_0_0/18%)]"
        >
          <span className="flex-1 bg-[#e70011]" />
          <span className="flex-1 bg-white" />
        </span>
        Made in Indonesia
      </p>
      <p className="mt-6 max-w-[80ch] text-sm">
        WhatsApp, Instagram, Facebook, Threads, TikTok, Discord, Shopee and the
        AI providers are trademarks of their owners, who have no part in
        Palaloe. Icons: Solar by{" "}
        <a
          href="https://www.figma.com/@480design"
          className="underline underline-offset-2"
        >
          480 Design
        </a>
        ,{" "}
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          className="underline underline-offset-2"
        >
          CC BY 4.0
        </a>
        .
      </p>
    </footer>
  );
}
