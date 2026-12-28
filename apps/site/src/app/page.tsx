import { Ai } from "@/components/ai";
import { Automations } from "@/components/automations";
import { Call } from "@/components/call";
import { Channels } from "@/components/channels";
import { Deals } from "@/components/deals";
import { Enterprise } from "@/components/enterprise";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Hero } from "@/components/hero";
import { Host } from "@/components/host";
import { Safe } from "@/components/safe";
import { Screens } from "@/components/screens";
import { Systems } from "@/components/systems";
import { Yours } from "@/components/yours";

export default function Page() {
  return (
    <div id="top">
      <a
        href="#main"
        className="bg-foreground text-background sr-only z-10 rounded-lg focus:not-sr-only focus:absolute focus:m-3 focus:px-4 focus:py-2"
      >
        Skip to the content
      </a>
      <Header />
      <main id="main">
        <Hero />
        {/* The page is a sheet on the brand's ground, as it is in the app. */}
        <div className="bg-background mx-0 rounded-[1.75rem] pb-28 md:mx-3 md:rounded-[2.25rem] md:pb-44">
          <Channels />
          <Ai />
          <Deals />
          <Call />
          <Automations />
          <Systems />
          <Safe />
          <Screens />
        </div>
        <Yours />
        <Host />
        <Enterprise />
      </main>
      <Footer />
    </div>
  );
}
