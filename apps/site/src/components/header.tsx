import { REPOSITORY, asset } from "@/lib/links";
import { Logo } from "./brand";
import { Icon } from "./icon";
import { ThemeToggle } from "./theme";

const PLACES = [
  ["#channels", "Channels"],
  ["#ai", "AI"],
  ["#deals", "Deals"],
  ["#automations", "Automations"],
  ["#systems", "Your systems"],
  ["#security", "Security"],
  ["#inside", "Inside"],
  ["#host", "Self-hosting"],
] as const;

const ROUND =
  "grid size-10 place-items-center rounded-full transition-colors duration-150 hover:bg-on-ground/10";

export function Header() {
  return (
    <header className="wrap text-on-ground flex h-20 items-center gap-6">
      <a href={asset("/")} aria-label="Palaloe" className="mr-auto rounded-sm">
        <Logo height={27} label="" />
      </a>
      <nav aria-label="Palaloe" className="hidden lg:block">
        <ul className="flex gap-7 text-[0.9375rem] font-medium">
          {PLACES.map(([href, label]) => (
            <li key={href}>
              <a
                href={asset(`/${href}`)}
                className="rounded-sm decoration-2 underline-offset-[0.4rem] hover:underline"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="-mr-2.5 flex">
        <ThemeToggle className={ROUND} />
        <a
          href={REPOSITORY}
          aria-label="Palaloe on GitHub"
          title="Palaloe on GitHub"
          className={ROUND}
        >
          <Icon name="tabler:brand-github" />
        </a>
      </div>
    </header>
  );
}
