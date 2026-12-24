import type { Metadata } from "next";
import { TeamView } from "./_components/team-view";

export const metadata: Metadata = { title: "Team" };

export default function Page() {
  return <TeamView />;
}
