import { titled } from "@/i18n/server";
import { WebhookPage } from "../_components/webhook-page";

export const generateMetadata = titled("Webhook");

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <WebhookPage id={(await params).id} />;
}
