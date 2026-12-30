import { titled } from "@/i18n/server";
import { CompaniesView } from "./_components/companies-view";

export const generateMetadata = titled("Companies");

export default function Page() {
  return <CompaniesView />;
}
