import { titled } from "@/i18n/server";
import { EditAgent } from "../_components/editor";

export const generateMetadata = titled("Agent");

export default async function Page({ params }: PageProps<"/ai-agents/[id]">) {
  const { id } = await params;
  return <EditAgent key={id} id={id} />;
}
