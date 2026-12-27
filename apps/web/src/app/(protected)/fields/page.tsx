import type { Metadata } from "next";
import { FieldsView } from "./_components/fields-view";

export const metadata: Metadata = { title: "Fields" };

export default function Page() {
  return <FieldsView />;
}
