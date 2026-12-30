import { titled } from "@/i18n/server";
import { ApiView } from "./_components/api-view";

export const generateMetadata = titled("API");

export default function Page() {
  return <ApiView />;
}
