import type { Metadata } from "next";
import { DealsView } from "./_components/deals-view";

export const metadata: Metadata = { title: "Deals" };

export default function Page() {
  return <DealsView />;
}
