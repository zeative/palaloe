import { CompanyPage } from "../_components/company-page";

export const metadata = { title: "Company" };

export default async function Page({ params }: PageProps<"/companies/[id]">) {
  const { id } = await params;
  return <CompanyPage key={id} id={id} />;
}
