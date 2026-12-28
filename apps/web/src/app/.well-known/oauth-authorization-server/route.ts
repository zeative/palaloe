import { apiUrl } from "@palaloe/contracts";
import { passOn, preflight } from "@/server/mcp";

export const dynamic = "force-dynamic";

/** How an app signs in here (RFC 8414). */
export const GET = (request: Request) => passOn(request, apiUrl.mcp.serverInfo);

export const OPTIONS = preflight;
