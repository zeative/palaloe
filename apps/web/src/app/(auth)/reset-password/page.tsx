import type { Metadata } from "next";
import { PASSWORD_MIN_LENGTH } from "@palaloe/contracts";
import { redirect } from "next/navigation";
import { saying } from "@/i18n/server";
import { AuthCard } from "../_components/auth-card";
import { ResetPasswordForm } from "./form";

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await saying()).t("Choose a new password"),
  // The address holds the token: it must not travel to other sites.
  referrer: "no-referrer",
});

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !token) redirect("/forgot-password");
  const { t } = await saying();
  return (
    <AuthCard
      title={t("Choose a new password")}
      description={t("{min} characters or more", { min: PASSWORD_MIN_LENGTH })}
    >
      <ResetPasswordForm token={token} />
    </AuthCard>
  );
}
