import TemplateForm from "../_components/template-form";

export const metadata = {
  title: "New Template | Palaloe",
  description: "Create a new WhatsApp message template",
};

export default function CreateTemplatePage() {
  return <TemplateForm mode="create" />;
}
