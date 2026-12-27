import type { Metadata } from "next";
import { UpdatesView } from "./_components/updates-view";

export const metadata: Metadata = { title: "Updates" };

export default function Page() {
  return <UpdatesView />;
}
