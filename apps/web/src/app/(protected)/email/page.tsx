import { Inbox } from "@/components/inbox/inbox";

export const metadata = { title: "Email" };

export default function Page() {
  return <Inbox platform="EMAIL" />;
}
