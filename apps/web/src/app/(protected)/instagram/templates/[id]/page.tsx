import { TemplateDetail } from "@/components/templates/detail";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("Template");

export default async function Page({
  params,
}: PageProps<"/instagram/templates/[id]">) {
  const { id } = await params;
  return <TemplateDetail id={id} channel="instagram" />;
}
