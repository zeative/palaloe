import { startSession } from "@/server/start-session";
import { apiUrl } from "@palaloe/contracts";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/** Signs in with a passkey. */
export const POST = (request: NextRequest) =>
  startSession(request, apiUrl.auth.sessionPasskey);
