import { titled } from "@/i18n/server";
import { ToolsView } from "./_components/tools-view";

export const generateMetadata = titled("Tools");

export default function Page() {
  return <ToolsView />;
}
