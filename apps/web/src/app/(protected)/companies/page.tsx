import type { Metadata } from "next";
import { CompaniesView } from "./_components/companies-view";

export const metadata: Metadata = { title: "Companies" };

export default function Page() {
  return <CompaniesView />;
}
