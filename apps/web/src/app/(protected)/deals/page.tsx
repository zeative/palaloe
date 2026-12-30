import { titled } from "@/i18n/server";
import { DealsView } from "./_components/deals-view";

export const generateMetadata = titled("Deals");

export default function Page() {
  return <DealsView />;
}
