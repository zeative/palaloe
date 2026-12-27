import { EditAgent } from "../_components/editor";

export const metadata = { title: "Agent" };

export default async function Page({ params }: PageProps<"/ai-agents/[id]">) {
  const { id } = await params;
  return <EditAgent key={id} id={id} />;
}
