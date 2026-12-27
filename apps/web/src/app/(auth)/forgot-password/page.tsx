import type { Metadata } from "next";
import Link from "next/link";
import { REPOSITORY } from "@/constants/brand";
import { authStatus } from "@/server/setup";
import { AuthCard } from "../_components/auth-card";
import { ForgotPasswordForm } from "./form";

export const metadata: Metadata = { title: "Forgot password" };

export default async function Page() {
  // Without a mail server no link would ever arrive: say so instead.
  const canEmail = (await authStatus())?.passwordReset ?? true;
  return (
    <AuthCard
      title="Forgot your password?"
      description={canEmail ? "We'll email you a link." : undefined}
      footer={<Link href="/login">Back to sign in</Link>}
    >
      {canEmail ? (
        <ForgotPasswordForm />
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <p>This server can&apos;t send emails.</p>
          <p className="text-muted-foreground">
            An owner can set a new one for you under Team, or{" "}
            <a
              href={`${REPOSITORY}/blob/main/docs/self-hosting.md#settings`}
              className="text-foreground font-medium underline underline-offset-4"
            >
              turn email on
            </a>
            .
          </p>
        </div>
      )}
    </AuthCard>
  );
}
