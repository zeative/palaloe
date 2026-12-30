import { titled } from "@/i18n/server";
import { ContactPage } from "../_components/contact-page";

export const generateMetadata = titled("Contact");

export default async function Page({ params }: PageProps<"/contacts/[id]">) {
  const { id } = await params;
  return <ContactPage key={id} id={id} />;
}
