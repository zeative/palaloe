import type { MetadataRoute } from "next";
import { PAGE_URL } from "@/lib/links";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: PAGE_URL }, { url: `${PAGE_URL}changelog` }];
}
