import { EditTemplate } from "@/components/templates/detail";

export const metadata = { title: "Edit template" };

export default async function Page({
  params,
}: PageProps<"/instagram/templates/[id]/edit">) {
  const { id } = await params;
  return <EditTemplate id={id} channel="instagram" />;
}
