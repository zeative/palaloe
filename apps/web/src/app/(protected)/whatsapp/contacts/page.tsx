import Container from "@/app/(protected)/contacts/_components/container";

export const metadata = { title: "Contacts" };

export default function WhatsAppContactsPage() {
  return <Container channel="WHATSAPP" />;
}
