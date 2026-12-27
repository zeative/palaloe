import type { Metadata } from "next";
import { Automations } from "@/components/automations/automations";

export const metadata: Metadata = { title: "Comments" };

export default function Page() {
  return <Automations channel="instagram" />;
}
