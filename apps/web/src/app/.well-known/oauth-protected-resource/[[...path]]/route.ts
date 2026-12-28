import { MCP_PATH, apiUrl } from "@palaloe/contracts";
import { nothing, passOn, preflight } from "@/server/mcp";

export const dynamic = "force-dynamic";

/** Where an app signs in for /mcp (RFC 9728): with its path, or for all of us. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const path = (await params).path?.join("/");
  return path === undefined || `/${path}` === MCP_PATH
    ? passOn(request, apiUrl.mcp.resourceInfo)
    : nothing();
}

export const OPTIONS = preflight;
