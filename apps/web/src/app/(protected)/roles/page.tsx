import { titled } from "@/i18n/server";
import { RoleList } from "./_components/role-list";

export const generateMetadata = titled("Roles");

export default function Page() {
  return <RoleList />;
}
