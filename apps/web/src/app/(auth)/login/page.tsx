import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/constants/brand";
import { AuthCard } from "../_components/auth-card";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return (
    <AuthCard
      title={`Sign in to ${APP_NAME}`}
      description="Use the account your team gave you."
      footer={
        <Link
          href="/forgot-password"
          className="hover:text-foreground underline underline-offset-4"
        >
          Forgot your password?
        </Link>
      }
    >
      <LoginForm />
    </AuthCard>
  );
}
