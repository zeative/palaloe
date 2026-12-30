import Link from "next/link";
import { REPOSITORY } from "@/constants/brand";
import { saying, titled } from "@/i18n/server";
import { authStatus } from "@/server/setup";
import { AuthCard } from "../_components/auth-card";
import { ForgotPasswordForm } from "./form";

export const generateMetadata = titled("Forgot password");

export default async function Page() {
  const { t, tx } = await saying();
  // Without a mail server no link would ever arrive: say so instead.
  const canEmail = (await authStatus())?.passwordReset ?? true;
  return (
    <AuthCard
      title={t("Forgot your password?")}
      description={canEmail ? t("We'll email you a link.") : undefined}
      footer={<Link href="/login">{t("Back to sign in")}</Link>}
    >
      {canEmail ? (
        <ForgotPasswordForm />
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <p>{t("This server can't send emails.")}</p>
          <p className="text-muted-foreground">
            {tx(
              "An owner can set a new one for you under Team, or <guide>turn email on</guide>.",
              {
                guide: (text) => (
                  <a
                    href={`${REPOSITORY}/blob/main/docs/self-hosting.md#settings`}
                    className="text-foreground font-medium underline underline-offset-4"
                  >
                    {text}
                  </a>
                ),
              },
            )}
          </p>
        </div>
      )}
    </AuthCard>
  );
}
