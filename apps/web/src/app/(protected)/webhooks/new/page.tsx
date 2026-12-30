import { titled } from "@/i18n/server";
import { WebhookPage } from "../_components/webhook-page";

export const generateMetadata = titled("New webhook");

export default function Page() {
  return <WebhookPage id={null} />;
}
