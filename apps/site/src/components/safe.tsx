import { clsx } from "clsx";
import { CODE, DOCS } from "@/lib/links";
import { Icon } from "./icon";
import { TryLink } from "./try-link";

/** What customers forward, and what became of it. The words are the app's. */
const FILES = [
  { name: "Wedding invitation.apk", found: "Program", is: "blocked" },
  { name: "Invoice 0231.pdf", found: "Program in disguise", is: "blocked" },
  { name: "Photos.zip", found: "Program inside: IMG_204.exe", is: "blocked" },
  { name: "Order form.xlsm", found: "Has macros", is: "asked" },
  { name: "Proof of payment.pdf", found: null, is: "open" },
] as const;

const LOOK = {
  blocked: {
    icon: "solar:shield-cross-linear",
    tile: "bg-destructive-soft text-destructive",
    words: "text-destructive",
    then: "Blocked",
  },
  asked: {
    icon: "solar:shield-warning-linear",
    tile: "bg-brand-soft text-brand-text",
    words: "text-brand-text",
    then: "Asks first",
  },
  open: {
    icon: "solar:document-text-linear",
    tile: "bg-muted text-muted-foreground",
    words: "text-muted-foreground",
    then: "Opens",
  },
};

const MORE = [
  ["solar:server-minimalistic-linear", "Checked on your own server"],
  ["solar:letter-opened-linear", "Forged emails are marked"],
  ["solar:key-minimalistic-linear", "Passkeys and two-step sign-in"],
  ["solar:shield-user-linear", "Roles, down to each part"],
  ["solar:clock-circle-linear", "Who did what, for a year"],
] as const;

export function Safe() {
  return (
    <section id="security" className="wrap pt-28 md:pt-44">
      <h2 className="type-section max-w-[15ch]">
        Not everyone who writes is a customer
      </h2>

      <div className="mt-12 grid grid-cols-1 gap-x-20 gap-y-20 md:mt-16 lg:grid-cols-2">
        <div>
          <h3 className="type-part">Files are looked at first</h3>
          <p className="text-muted-foreground mt-2">
            Before anyone on your team can open them.
          </p>
          <ul className="mt-8 flex flex-col gap-2.5">
            {FILES.map(({ name, found, is }) => {
              const { icon, tile, words, then } = LOOK[is];
              return (
                <li
                  key={name}
                  className="bg-card shadow-float flex items-center gap-3.5 rounded-2xl p-3 pr-4"
                >
                  <span
                    className={clsx(
                      "grid size-11 shrink-0 place-items-center rounded-xl",
                      tile,
                    )}
                  >
                    <Icon name={icon} />
                  </span>
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className="block truncate font-medium">{name}</span>
                    <span
                      className={clsx("block truncate text-[0.875rem]", words)}
                    >
                      {found ?? "Nothing found"}
                    </span>
                  </span>
                  <span className="text-muted-foreground shrink-0 text-[0.875rem]">
                    {then}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <h3 className="type-part">Links are read letter by letter</h3>
          <p className="text-muted-foreground mt-2">
            This is the check in the app. Try it.
          </p>
          <TryLink />
        </div>
      </div>

      <div className="mt-20 md:mt-24">
        <h3 className="type-part">And the door is locked</h3>
        <ul className="mt-6 flex flex-wrap gap-x-9 gap-y-4">
          {MORE.map(([icon, words]) => (
            <li
              key={words}
              className="flex items-center gap-2.5 text-[1.0625rem] font-medium"
            >
              <Icon name={icon} />
              {words}
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground mt-8">
          Read it for yourself: <Out href={CODE.scanner}>the file scanner</Out>,{" "}
          <Out href={CODE.links}>the link rules</Out>, and{" "}
          <Out href={DOCS.files}>what they miss</Out>.
        </p>
      </div>
    </section>
  );
}

const Out = ({ href, children }: { href: string; children: string }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="text-foreground decoration-foreground/30 hover:decoration-foreground underline underline-offset-4 transition-colors duration-150"
  >
    {children}
  </a>
);
