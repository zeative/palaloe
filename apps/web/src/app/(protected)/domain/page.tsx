import { titled } from "@/i18n/server";
import { DomainView } from "./_components/domain-view";

export const generateMetadata = titled("Domain");

export default function Page() {
  return <DomainView />;
}
