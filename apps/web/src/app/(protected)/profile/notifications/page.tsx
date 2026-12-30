import { titled } from "@/i18n/server";
import { NotificationsView } from "./_components/notifications-view";

export const generateMetadata = titled("Notifications");

export default function Page() {
  return <NotificationsView />;
}
