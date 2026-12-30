import { titled } from "@/i18n/server";
import { SecurityView } from "./_components/security-view";

export const generateMetadata = titled("Security");

export default function Page() {
  return <SecurityView />;
}
