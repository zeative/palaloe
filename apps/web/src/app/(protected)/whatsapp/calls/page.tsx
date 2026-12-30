import { PastCalls } from "@/components/calls/past-calls";
import { titled } from "@/i18n/server";

export const generateMetadata = titled("Calls");

export default function Page() {
  return <PastCalls />;
}
