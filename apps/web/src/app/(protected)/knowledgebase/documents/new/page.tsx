import { titled } from "@/i18n/server";
import { NewDocument } from "../_components/document-page";

export const generateMetadata = titled("New document");

export default function Page() {
  return <NewDocument />;
}
