import { APP_NAME, APP_TAGLINE, logoUrl } from "@/constants/brand";
import { appearance } from "@/server/site";
import type { MetadataRoute } from "next";

// Installs Palaloe as an app (Chrome, Edge, Android). Icons are generated with
// the rest of the brand files: see DESIGN.md, "Logo files".
export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { name: own, logo } = await appearance();
  const name = own ?? APP_NAME;
  return {
    name,
    short_name: name,
    description: APP_TAGLINE,
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: logo
      ? [{ src: logoUrl(logo), sizes: "any", type: "image/png" }]
      : [
          { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/brand/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
  };
}
