import { EditDocument } from "../_components/document-page";

export const metadata = { title: "Document" };

export default async function Page({
  params,
}: PageProps<"/knowledgebase/documents/[id]">) {
  const { id } = await params;
  return <EditDocument key={id} id={id} />;
}
