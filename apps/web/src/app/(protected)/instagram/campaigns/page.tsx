import { CampaignList } from "@/components/campaigns/list";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("Campaigns");

export default function Page() {
  return <CampaignList channel="instagram" />;
}
