import { CampaignDetail } from "@/components/campaigns/detail";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("Campaign");

export default async function Page({
  params,
}: PageProps<"/instagram/campaigns/[id]">) {
  const { id } = await params;
  return <CampaignDetail id={id} channel="instagram" />;
}
