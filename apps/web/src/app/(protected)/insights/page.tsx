import { titled } from "@/i18n/server";
import InsightsContainer from "./_components/container";

export const generateMetadata = titled("AI insights");

export default function InsightsPage() {
  return <InsightsContainer />;
}
