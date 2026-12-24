import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "../_components/auth-card";
import { ResetPasswordForm } from "./form";

export const metadata: Metadata = {
  title: "Choose a new password",
  // The address holds the token: it must not travel to other sites.
  referrer: "no-referrer",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !token) redirect("/forgot-password");
  return (
    <AuthCard
      title="Choose a new password"
      description="At least 8 characters."
    >
      <ResetPasswordForm token={token} />
    </AuthCard>
  );
}
