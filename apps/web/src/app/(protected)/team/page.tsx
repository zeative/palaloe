import { titled } from "@/i18n/server";
import { TeamView } from "./_components/team-view";

export const generateMetadata = titled("Team");

export default function Page() {
  return <TeamView />;
}
