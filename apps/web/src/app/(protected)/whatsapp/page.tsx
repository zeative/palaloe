import type { Metadata } from "next";
import { Inbox } from "@/components/inbox/inbox";

export const metadata: Metadata = { title: "WhatsApp" };

export default function Page() {
  return <Inbox platform="WHATSAPP" />;
}
