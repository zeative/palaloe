import type { Metadata } from "next";
import { RoleList } from "./_components/role-list";

export const metadata: Metadata = { title: "Roles" };

export default function Page() {
  return <RoleList />;
}
