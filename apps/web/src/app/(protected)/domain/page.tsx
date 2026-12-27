import type { Metadata } from "next";
import { DomainView } from "./_components/domain-view";

export const metadata: Metadata = { title: "Domain" };

export default function Page() {
  return <DomainView />;
}
