import { REPOSITORY } from "@/lib/links";
import { ButtonLink } from "./button";
import { Icon } from "./icon";
import { Inbox } from "./inbox/inbox";

export function Hero() {
  return (
    <section className="wrap pt-6 pb-14 md:pt-8 md:pb-20">
      <div className="text-on-ground">
        <h1 className="type-hero max-w-[19ch]">
          Answer every buyer from one inbox
        </h1>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-x-12 gap-y-6 md:mt-8">
          <p className="type-lead max-w-[37rem]">
            WhatsApp, Instagram, Facebook, Threads, TikTok, Discord, email and
            marketplace chats, with an AI you can check and a CRM behind it.
            Open source, on your own server.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink look="ground" href="#host">
              Host it yourself
            </ButtonLink>
            <ButtonLink look="outline" href={REPOSITORY}>
              <Icon name="tabler:brand-github" />
              GitHub
            </ButtonLink>
          </div>
        </div>
      </div>
      <div className="mt-9 md:mt-12">
        <Inbox />
      </div>
    </section>
  );
}
