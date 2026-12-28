import type { Metadata } from "next";
import { WebhookPage } from "../_components/webhook-page";

export const metadata: Metadata = { title: "Webhook" };

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <WebhookPage id={(await params).id} />;
}
