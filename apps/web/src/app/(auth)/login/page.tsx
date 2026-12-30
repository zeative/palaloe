import Link from "next/link";
import { redirect } from "next/navigation";
import { APP_NAME } from "@/constants/brand";
import { saying, titled } from "@/i18n/server";
import { authStatus } from "@/server/setup";
import { appearance } from "@/server/site";
import { AuthCard } from "../_components/auth-card";
import { LoginForm } from "./form";

export const generateMetadata = titled("Sign in");

/** Where they were on their way to: an app that waits to be let in, or the inbox. */
const nextOf = (next: string | string[] | undefined) =>
  typeof next === "string" && next.startsWith("/connect?") ? next : "/inbox";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const next = nextOf((await searchParams).next);
  // Nobody could sign in to a new install: it starts with its owner.
  const status = await authStatus();
  if (status?.needsOwner) redirect("/setup");
  const { name } = await appearance();
  const { t } = await saying();
  return (
    <AuthCard
      title={t("Sign in to {name}", { name: name ?? APP_NAME })}
      footer={<Link href="/forgot-password">{t("Forgot your password?")}</Link>}
    >
      <LoginForm hasPasskeys={status?.passkeys ?? false} next={next} />
    </AuthCard>
  );
}
