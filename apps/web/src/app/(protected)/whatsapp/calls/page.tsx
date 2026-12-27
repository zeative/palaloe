import type { Metadata } from "next";
import { PastCalls } from "@/components/calls/past-calls";

export const metadata: Metadata = { title: "Calls" };

export default function Page() {
  return <PastCalls />;
}
