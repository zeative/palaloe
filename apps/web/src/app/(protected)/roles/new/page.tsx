import { titled } from "@/i18n/server";
import { RolePage } from "../_components/role-page";

export const generateMetadata = titled("New role");

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  return <RolePage id={null} from={(await searchParams).from} />;
}
