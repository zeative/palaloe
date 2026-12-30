import { TemplateForm } from "@/components/templates/form";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("New template");

export default function Page() {
  return <TemplateForm channel="instagram" />;
}
