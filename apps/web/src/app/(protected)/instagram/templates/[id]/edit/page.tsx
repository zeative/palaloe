import { EditTemplate } from "@/components/templates/detail";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("Edit template");

export default async function Page({
  params,
}: PageProps<"/instagram/templates/[id]/edit">) {
  const { id } = await params;
  return <EditTemplate id={id} channel="instagram" />;
}
