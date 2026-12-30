import { titled } from "@/i18n/server";
import { ModelsView } from "./_components/models-view";

export const generateMetadata = titled("Models");

export default function Page() {
  return <ModelsView />;
}
