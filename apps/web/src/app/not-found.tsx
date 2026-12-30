import Link from "next/link";
import { AppMark } from "@/components/app-mark";
import { Button } from "@/components/ui/button";
import { saying } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await saying();
  return (
    <main className="bg-rail relative isolate flex min-h-dvh w-full flex-col items-center justify-center px-4 py-12">
      <div
        aria-hidden
        className="texture-dots absolute inset-0 -z-10 [mask-image:radial-gradient(26rem_20rem_at_center,black,transparent)]"
      />
      <AppMark size={44} />
      <h1 className="font-display mt-5 text-xl font-bold tracking-[-0.02em]">
        {t("This page isn't here")}
      </h1>
      <Button asChild size="sm" className="mt-4">
        <Link href="/inbox">{t("Open the inbox")}</Link>
      </Button>
    </main>
  );
}
