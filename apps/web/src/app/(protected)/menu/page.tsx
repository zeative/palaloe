import { titled } from "@/i18n/server";
import { Menu } from "./_components/menu";

export const generateMetadata = titled("Menu");

export default function Page() {
  return <Menu />;
}
