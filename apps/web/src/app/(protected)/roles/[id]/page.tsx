import { titled } from "@/i18n/server";
import { RolePage } from "../_components/role-page";

export const generateMetadata = titled("Role");

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <RolePage id={(await params).id} />;
}
