import type { Metadata } from "next";
import { ApiView } from "./_components/api-view";

export const metadata: Metadata = { title: "API" };

export default function Page() {
  return <ApiView />;
}
