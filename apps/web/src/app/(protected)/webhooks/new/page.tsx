import type { Metadata } from "next";
import { WebhookPage } from "../_components/webhook-page";

export const metadata: Metadata = { title: "New webhook" };

export default function Page() {
  return <WebhookPage id={null} />;
}
