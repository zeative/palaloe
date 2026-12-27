import type { Metadata } from "next";
import { LabelsView } from "./_components/labels-view";

export const metadata: Metadata = { title: "Stages and tags" };

export default function Page() {
  return <LabelsView />;
}
