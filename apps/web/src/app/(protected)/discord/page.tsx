import type { Metadata } from "next";
import { Inbox } from "@/components/inbox/inbox";

export const metadata: Metadata = { title: "Discord" };

export default function Page() {
  return <Inbox platform="DISCORD" />;
}
