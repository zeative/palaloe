import type { Metadata } from "next";
import { ButtonLink } from "@/components/button";
import { asset } from "@/lib/links";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="wrap text-on-ground flex min-h-svh flex-col items-start justify-center gap-8 py-20">
      <h1 className="type-hero">Nothing at this address</h1>
      <ButtonLink look="ground" href={asset("/")}>
        Go to the front page
      </ButtonLink>
    </main>
  );
}
