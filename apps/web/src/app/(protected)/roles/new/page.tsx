import type { Metadata } from "next";
import { RolePage } from "../_components/role-page";

export const metadata: Metadata = { title: "New role" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  return <RolePage id={null} from={(await searchParams).from} />;
}
