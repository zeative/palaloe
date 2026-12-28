import { headers } from "next/headers";
import { originOf } from "@/server/origin";
import { AppearanceView } from "./_components/view";

export const metadata = { title: "Appearance" };

export default async function Page() {
  return <AppearanceView host={originOf(await headers()).host} />;
}
