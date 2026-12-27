import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { APP_NAME } from "@/constants/brand";
import { authStatus } from "@/server/setup";
import { appearance } from "@/server/site";
import { AuthCard } from "../_components/auth-card";
import { SetupForm } from "./form";

export const metadata: Metadata = { title: "Welcome" };

/** The first page of a new install, until somebody has an account. */
export default async function Page() {
  const status = await authStatus();
  if (!status?.needsOwner) redirect("/login");
  const { name } = await appearance();
  return (
    <AuthCard title={`Welcome to ${name ?? APP_NAME}`}>
      <SetupForm codeInEnvironment={status.codeInEnvironment} />
    </AuthCard>
  );
}
