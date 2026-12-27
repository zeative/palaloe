import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { APP_NAME } from "@/constants/brand";
import { authStatus } from "@/server/setup";
import { appearance } from "@/server/site";
import { AuthCard } from "../_components/auth-card";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page() {
  // Nobody could sign in to a new install: it starts with its owner.
  const status = await authStatus();
  if (status?.needsOwner) redirect("/setup");
  const { name } = await appearance();
  return (
    <AuthCard
      title={`Sign in to ${name ?? APP_NAME}`}
      footer={<Link href="/forgot-password">Forgot your password?</Link>}
    >
      <LoginForm hasPasskeys={status?.passkeys ?? false} />
    </AuthCard>
  );
}
