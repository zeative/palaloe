import { titled } from "@/i18n/server";
import { FieldsView } from "./_components/fields-view";

export const generateMetadata = titled("Fields");

export default function Page() {
  return <FieldsView />;
}
