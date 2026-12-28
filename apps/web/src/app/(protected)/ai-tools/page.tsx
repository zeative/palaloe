import type { Metadata } from "next";
import { ToolsView } from "./_components/tools-view";

export const metadata: Metadata = { title: "Tools" };

export default function Page() {
  return <ToolsView />;
}
