import { titled } from "@/i18n/server";
import { UpdatesView } from "./_components/updates-view";

export const generateMetadata = titled("Updates");

export default function Page() {
  return <UpdatesView />;
}
