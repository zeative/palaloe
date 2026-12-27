import { CampaignDetail } from "@/components/campaigns/detail";

export const metadata = { title: "Campaign" };

export default async function Page({
  params,
}: PageProps<"/whatsapp/campaigns/[id]">) {
  const { id } = await params;
  return <CampaignDetail id={id} channel="whatsapp" />;
}
