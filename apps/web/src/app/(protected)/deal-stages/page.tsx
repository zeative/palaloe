import { titled } from "@/i18n/server";
import { DealStagesView } from "./_components/deal-stages-view";

export const generateMetadata = titled("Deal stages");

export default function Page() {
  return <DealStagesView />;
}
