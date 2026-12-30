import { Inbox } from "@/components/inbox/inbox";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("Inbox");

export default function Page() {
  return <Inbox />;
}
