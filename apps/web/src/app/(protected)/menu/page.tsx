import type { Metadata } from "next";
import { Menu } from "./_components/menu";

export const metadata: Metadata = { title: "Menu" };

export default function Page() {
  return <Menu />;
}
