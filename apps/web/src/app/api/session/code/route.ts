import { startSession } from "@/server/start-session";
import { apiUrl } from "@palaloe/contracts";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/** The second step: a code after the password. */
export const POST = (request: NextRequest) =>
  startSession(request, apiUrl.auth.sessionCode);
