import type { Metadata } from "next";
import { Inbox } from "@/components/inbox/inbox";

export const metadata: Metadata = { title: "TikTok" };

export default function Page() {
  return <Inbox platform="TIKTOK" />;
}
