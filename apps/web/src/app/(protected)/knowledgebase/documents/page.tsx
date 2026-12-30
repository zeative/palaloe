import { titled } from "@/i18n/server";
import DocumentsView from "./_components/documents-view";

export const generateMetadata = titled("Documents");

export default function DocumentsPage() {
  return <DocumentsView />;
}
