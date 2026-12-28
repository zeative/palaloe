import { apiUrl, isBrandPicture } from "@palaloe/contracts";
import { callApi } from "@/server/session";

export const dynamic = "force-dynamic";

/** The install's own pictures, public like the sign-in page that shows them. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ picture: string }> },
) {
  const { picture } = await params;
  const response = isBrandPicture(picture)
    ? await callApi(apiUrl.appearance.picture(picture)).catch(() => null)
    : null;
  if (!response?.ok) return new Response(null, { status: 404 });
  return new Response(response.body, {
    headers: {
      "Content-Type": response.headers.get("content-type") ?? "image/png",
      // Its address carries a version (pictureUrl), so it never goes stale.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
