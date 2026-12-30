import { redirect } from "next/navigation";
import { APP_NAME } from "@/constants/brand";
import { saying, titled } from "@/i18n/server";
import { authStatus } from "@/server/setup";
import { appearance } from "@/server/site";
import { AuthCard } from "../_components/auth-card";
import { SetupForm } from "./form";

export const generateMetadata = titled("Welcome");

/** The first page of a new install, until somebody has an account. */
export default async function Page() {
  const status = await authStatus();
  if (!status?.needsOwner) redirect("/login");
  const { name } = await appearance();
  const { t } = await saying();
  return (
    <AuthCard title={t("Welcome to {name}", { name: name ?? APP_NAME })}>
      <SetupForm codeInEnvironment={status.codeInEnvironment} />
    </AuthCard>
  );
}
