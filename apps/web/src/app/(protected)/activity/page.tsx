import { titled } from "@/i18n/server";
import { ActivityView } from "./_components/activity-view";

export const generateMetadata = titled("Activity");

export default function Page() {
  return <ActivityView />;
}
