import { Automations } from "@/components/automations/automations";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("Comments");

export default function Page() {
  return <Automations channel="instagram" />;
}
