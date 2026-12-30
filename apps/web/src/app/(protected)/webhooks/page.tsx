import { titled } from "@/i18n/server";
import { WebhooksView } from "./_components/webhooks-view";

export const generateMetadata = titled("Webhooks");

export default function Page() {
  return <WebhooksView />;
}
