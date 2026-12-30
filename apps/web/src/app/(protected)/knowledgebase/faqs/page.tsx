import { titled } from "@/i18n/server";
import FaqsView from "./_components/faqs-view";

export const generateMetadata = titled("FAQs");

export default function FAQsPage() {
  return <FaqsView />;
}
