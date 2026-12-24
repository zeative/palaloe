import { redirect } from "next/navigation";
import { currentUser } from "@/server/session";

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (await currentUser()) redirect("/dashboard");
  return children;
}
