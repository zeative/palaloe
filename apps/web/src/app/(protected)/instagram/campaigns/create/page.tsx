import { CampaignForm } from "@/components/campaigns/form";

export const metadata = { title: "New campaign" };

export default function Page() {
  return <CampaignForm channel="instagram" />;
}
