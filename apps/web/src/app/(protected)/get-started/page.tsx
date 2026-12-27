import type { Metadata } from "next";
import { operator } from "@/server/operator";
import { GetStarted } from "./_components/get-started";

export const metadata: Metadata = { title: "Get started" };

export default async function Page() {
  return <GetStarted hasPrivacyPolicy={(await operator()) !== null} />;
}
