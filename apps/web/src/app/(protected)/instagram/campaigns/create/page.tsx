import { CampaignForm } from "@/components/campaigns/form";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("New campaign");

export default function Page() {
  return <CampaignForm channel="instagram" />;
}
