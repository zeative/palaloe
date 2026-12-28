import { apiUrl } from "@palaloe/contracts";
import { nothing, passOn, preflight } from "@/server/mcp";

export const dynamic = "force-dynamic";

const { root, register, token, revoke } = apiUrl.mcp;
type TContext = { params: Promise<{ path?: string[] }> };
const pathOf = async ({ params }: TContext) =>
  [root, ...((await params).path ?? [])].join("/");

/** What AI apps talk to, and where they get their tokens. */
export async function POST(request: Request, context: TContext) {
  const path = await pathOf(context);
  return [root, register, token, revoke].includes(path)
    ? passOn(request, path)
    : nothing();
}

/** Somebody who opens the address in a browser is led to what it is for. */
export async function GET(request: Request, context: TContext) {
  if ((await pathOf(context)) !== root) return nothing();
  if (request.headers.get("accept")?.includes("text/html")) {
    return new Response(null, {
      status: 307,
      headers: { Location: "/connected-apps" },
    });
  }
  return passOn(request, root);
}

export const DELETE = async (request: Request, context: TContext) =>
  (await pathOf(context)) === root ? passOn(request, root) : nothing();

export const OPTIONS = async (_: Request, context: TContext) =>
  [register, token, revoke].includes(await pathOf(context))
    ? preflight()
    : nothing();
