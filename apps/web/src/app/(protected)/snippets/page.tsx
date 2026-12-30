import { titled } from "@/i18n/server";
import SnippetsView from "./_components/snippets-view";

export const generateMetadata = titled("Snippets");

export default function SnippetsPage() {
  return <SnippetsView />;
}
