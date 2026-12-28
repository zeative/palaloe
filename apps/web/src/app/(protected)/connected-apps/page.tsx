import type { Metadata } from "next";
import { AppsView } from "./_components/apps-view";

export const metadata: Metadata = { title: "MCP" };

export default function Page() {
  return <AppsView />;
}
