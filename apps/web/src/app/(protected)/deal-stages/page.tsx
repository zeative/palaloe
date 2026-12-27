import type { Metadata } from "next";
import { DealStagesView } from "./_components/deal-stages-view";

export const metadata: Metadata = { title: "Deal stages" };

export default function Page() {
  return <DealStagesView />;
}
