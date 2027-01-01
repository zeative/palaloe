import Container from "@/app/(protected)/contacts/_components/container";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("Contacts");

export default function Page() {
  return <Container channel="FACEBOOK" />;
}
