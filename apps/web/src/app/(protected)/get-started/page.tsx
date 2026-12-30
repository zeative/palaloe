import { titled } from "@/i18n/server";
import { operator } from "@/server/operator";
import { GetStarted } from "./_components/get-started";

export const generateMetadata = titled("Get started");

export default async function Page() {
  return <GetStarted hasPrivacyPolicy={(await operator()) !== null} />;
}
