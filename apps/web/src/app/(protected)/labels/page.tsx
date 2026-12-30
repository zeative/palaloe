import { titled } from "@/i18n/server";
import { LabelsView } from "./_components/labels-view";

export const generateMetadata = titled("Stages and tags");

export default function Page() {
  return <LabelsView />;
}
