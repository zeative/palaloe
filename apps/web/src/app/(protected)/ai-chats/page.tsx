import { titled } from "@/i18n/server";
import { ChatsView } from "./_components/chats-view";

export const generateMetadata = titled("Chats");

export default function Page() {
  return <ChatsView />;
}
