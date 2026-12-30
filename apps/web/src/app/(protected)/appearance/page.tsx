import { headers } from "next/headers";
import { titled } from "@/i18n/server";
import { originOf } from "@/server/origin";
import { AppearanceView } from "./_components/view";

export const generateMetadata = titled("Appearance");

export default async function Page() {
  return <AppearanceView host={originOf(await headers()).host} />;
}
