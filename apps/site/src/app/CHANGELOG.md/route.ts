import { changelog } from "@/lib/changelog";

export const dynamic = "force-static";

/** The file as it is: installs read it here when GitHub does not answer. */
export const GET = () =>
  new Response(changelog(), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
