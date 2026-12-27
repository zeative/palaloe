import { AuthProvider } from "@/stores/auth";
import { addedAccounts } from "@/server/channels";
import { requireUser } from "@/server/session";
import { AppShell } from "./_components/app-shell";

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, accounts] = await Promise.all([requireUser(), addedAccounts()]);
  return (
    <AuthProvider user={user}>
      <AppShell accounts={accounts}>{children}</AppShell>
    </AuthProvider>
  );
}
