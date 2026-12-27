import { ContactPage } from "../_components/contact-page";

export const metadata = { title: "Contact" };

export default async function Page({ params }: PageProps<"/contacts/[id]">) {
  const { id } = await params;
  return <ContactPage key={id} id={id} />;
}
