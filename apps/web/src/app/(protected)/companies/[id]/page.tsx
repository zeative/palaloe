import { titled } from "@/i18n/server";
import { CompanyPage } from "../_components/company-page";

export const generateMetadata = titled("Company");

export default async function Page({ params }: PageProps<"/companies/[id]">) {
  const { id } = await params;
  return <CompanyPage key={id} id={id} />;
}
