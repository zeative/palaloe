import { Inbox } from "@/components/inbox/inbox";

export const metadata = { title: "WhatsApp" };

export default function Page() {
  return <Inbox platform="WHATSAPP" />;
}
