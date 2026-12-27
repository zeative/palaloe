import Link from "next/link";
import { AppMark } from "@/components/app-mark";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="bg-rail relative isolate flex min-h-dvh w-full flex-col items-center justify-center px-4 py-12">
      <div
        aria-hidden
        className="texture-dots absolute inset-0 -z-10 [mask-image:radial-gradient(26rem_20rem_at_center,black,transparent)]"
      />
      <AppMark size={44} />
      <h1 className="font-display mt-5 text-xl font-bold tracking-[-0.02em]">
        This page isn&apos;t here
      </h1>
      <Button asChild size="sm" className="mt-4">
        <Link href="/inbox">Open the inbox</Link>
      </Button>
    </main>
  );
}
