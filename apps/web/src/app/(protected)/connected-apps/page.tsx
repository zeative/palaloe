import { titled } from "@/i18n/server";
import { AppsView } from "./_components/apps-view";

export const generateMetadata = titled("MCP");

export default function Page() {
  return <AppsView />;
}
