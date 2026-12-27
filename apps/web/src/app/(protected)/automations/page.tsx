import type { Metadata } from "next";
import { Automations } from "@/components/automations/automations";

export const metadata: Metadata = { title: "Automations" };

export default function Page() {
  return <Automations />;
}
