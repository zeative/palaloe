import { AuthProvider } from "@/stores/auth";
import { requireUser } from "@/server/session";
import { AppShell } from "./_components/app-shell";

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  return (
    <AuthProvider user={user}>
      <AppShell>{children}</AppShell>
    </AuthProvider>
  );
}
