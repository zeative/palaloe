import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "../_components/auth-card";
import { ForgotPasswordForm } from "./form";

export const metadata: Metadata = { title: "Forgot password" };

export default function Page() {
  return (
    <AuthCard
      title="Forgot your password?"
      description="We'll email you a link to choose a new one."
      footer={
        <Link
          href="/login"
          className="hover:text-foreground underline underline-offset-4"
        >
          Back to sign in
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthCard>
  );
}
