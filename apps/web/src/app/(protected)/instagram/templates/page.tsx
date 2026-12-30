import { TemplateList } from "@/components/templates/list";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("Templates");

export default function Page() {
  return <TemplateList channel="instagram" />;
}
