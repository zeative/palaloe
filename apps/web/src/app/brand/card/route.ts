import { appearance } from "@/server/site";
import { linkCardPng } from "@/server/link-card";

export const dynamic = "force-dynamic";

/** What a shared link shows until someone brings a picture: their name and logo. */
export async function GET() {
  try {
    return new Response(await linkCardPng(await appearance()), {
      headers: {
        "Content-Type": "image/png",
        // Its address carries a version (linkCardVersion).
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error("The picture of the link was not drawn", error);
    return new Response(null, {
      status: 302,
      headers: {
        Location: "/brand/link-preview.png",
        "Cache-Control": "no-store",
      },
    });
  }
}
