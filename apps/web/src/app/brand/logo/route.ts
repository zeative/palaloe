import { apiUrl } from "@palaloe/contracts";
import { callApi } from "@/server/session";

export const dynamic = "force-dynamic";

/** The install's own logo, public like the sign-in page that shows it. */
export async function GET() {
  const response = await callApi(apiUrl.appearance.logo).catch(() => null);
  if (!response?.ok) return new Response(null, { status: 404 });
  return new Response(response.body, {
    headers: {
      "Content-Type": "image/png",
      // Its address carries a version (logoUrl), so it never goes stale.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
