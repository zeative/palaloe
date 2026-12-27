import { CampaignList } from "@/components/campaigns/list";

export const metadata = { title: "Campaigns" };

export default function Page() {
  return <CampaignList channel="instagram" />;
}
