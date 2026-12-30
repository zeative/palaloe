import {
  type TMcpAsk,
  type TMcpAsked,
  type TResponse,
  apiUrl,
  mcpAskSchema,
} from "@palaloe/contracts";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/app/(auth)/_components/auth-card";
import { AppLogo } from "@/components/app-logo";
import { AppMark } from "@/components/app-mark";
import { Button } from "@/components/ui/button";
import { saying } from "@/i18n/server";
import { originOf } from "@/server/origin";
import { callApi, currentUser, sessionToken } from "@/server/session";
import { ConnectForm } from "./form";

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await saying()).t("Connect an app"),
  // The address says what the app will prove itself with.
  referrer: "no-referrer",
});

type TGiven = Record<string, string | string[] | undefined>;

async function ask(what: TMcpAsk): Promise<TResponse<TMcpAsked>> {
  const { isSafe, host } = originOf(await headers());
  const response = await callApi(apiUrl.mcp.ask, {
    method: "POST",
    token: await sessionToken(),
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-Host": host,
      "X-Forwarded-Proto": isSafe ? "https" : "http",
    },
    body: JSON.stringify(what),
  });
  return response.json();
}

/** An AI app wants in: who it is, as whom it would work, and how far it may go. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<TGiven>;
}) {
  const given = await searchParams;
  const { t, said } = await saying();
  const user = await currentUser();
  if (!user) {
    const query = new URLSearchParams(
      Object.entries(given).flatMap(([name, value]) =>
        typeof value === "string" ? [[name, value]] : [],
      ),
    );
    redirect(`/login?${new URLSearchParams({ next: `/connect?${query}` })}`);
  }
  const what = mcpAskSchema.safeParse(given);
  const { content, message } = what.success
    ? await ask(what.data)
    : {
        content: null,
        message: t("Start again from the app you want to connect"),
      };
  if (!what.success || !content) {
    return (
      <AuthCard
        title={t("This can't be connected")}
        description={said(message)}
      >
        {null}
      </AuthCard>
    );
  }
  if ("trouble" in content) {
    return (
      <AuthCard
        title={t("{name} can't be connected", { name: content.name })}
        description={said(content.trouble)}
      >
        <Button asChild variant="outline" className="w-full">
          <a href={content.redirect}>
            {t("Back to {page}", { page: content.host })}
          </a>
        </Button>
      </AuthCard>
    );
  }
  const { name, host, isLocal, access } = content;
  return (
    <AuthCard
      title={t("Connect {name}", { name })}
      description={isLocal ? t("{host}, on your computer", { host }) : host}
      mark={
        <span className="flex items-center gap-2.5">
          <AppMark size={36} />
          <span className="border-input w-6 border-t border-dashed" />
          <span className="bg-muted grid size-9 place-items-center rounded-xl">
            <AppLogo host={host} className="size-5" />
          </span>
        </span>
      }
    >
      <ConnectForm ask={what.data} access={access} email={user.email} />
    </AuthCard>
  );
}
