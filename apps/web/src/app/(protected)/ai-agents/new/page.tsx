import { titled } from "@/i18n/server";
import { NewAgent } from "../_components/editor";

export const generateMetadata = titled("New agent");

export default function Page() {
  return <NewAgent />;
}
