import { TemplateDetail } from "@/components/templates/detail";

export const metadata = { title: "Template" };

export default async function Page({
  params,
}: PageProps<"/instagram/templates/[id]">) {
  const { id } = await params;
  return <TemplateDetail id={id} channel="instagram" />;
}
