import { titled } from "@/i18n/server";
import { CallsView } from "./_components/calls-view";

export const generateMetadata = titled("Calls");

export default function Page() {
  return <CallsView />;
}
