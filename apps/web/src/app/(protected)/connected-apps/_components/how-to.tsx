"use client";

import { useState } from "react";
import { CopyBlock } from "@/components/copy";
import { OutLink } from "@/components/out-link";
import { Segmented } from "@/components/ui/segmented";
import { APP_NAME } from "@/constants/brand";
import { inWords, t, tx } from "@/i18n";
import { useSite } from "@/stores/site";

const APPS = inWords(
  () =>
    [
      { value: "claude", label: "Claude" },
      { value: "chatgpt", label: "ChatGPT" },
      { value: "claude-code", label: "Claude Code" },
      { value: "cursor", label: "Cursor" },
      { value: "other", label: t("Other") },
    ] as const,
);
type TApp = ReturnType<typeof APPS>[number]["value"];

/** "Toko Kopi" is `toko-kopi` where a name has no spaces. */
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "palaloe";

const Steps = ({ children }: { children: React.ReactNode[] }) => (
  <ol className="flex flex-col gap-2.5 text-sm">
    {children.map((step, i) => (
      <li key={i} className="flex min-w-0 items-start gap-2.5">
        <span className="bg-muted text-muted-foreground grid size-5 shrink-0 place-items-center rounded-full text-xs tabular-nums">
          {i + 1}
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5">
          {step}
        </span>
      </li>
    ))}
  </ol>
);

/**
 * Where the address goes in each app, in that app's words. Checked with their
 * own documentation in December 2026.
 */
export function HowTo({ address }: { address: string }) {
  const [app, setApp] = useState<TApp>("claude");
  const slug = slugOf(useSite().name || APP_NAME);
  const config = { url: address };
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Segmented
        label={t("App")}
        options={APPS()}
        value={app}
        onChange={setApp}
        className="custom-scrollbar max-w-full overflow-x-auto"
      />
      {app === "claude" ? (
        <Steps>
          <>
            {tx("{page} › Add › Add custom connector", {
              page: (
                <OutLink href="https://claude.ai/customize/connectors">
                  Connectors
                </OutLink>
              ),
            })}
          </>
          <>{t("Paste the address")}</>
          <>{t("Connect")}</>
        </Steps>
      ) : app === "chatgpt" ? (
        <Steps>
          <>
            {tx("{page} › + › Add custom MCP server", {
              page: (
                <OutLink href="https://chatgpt.com/plugins">Plugins</OutLink>
              ),
            })}
          </>
          <>{t("Paste the address")}</>
          <>{t("Create as a plugin")}</>
        </Steps>
      ) : app === "claude-code" ? (
        <Steps>
          <span key="add" className="min-w-0 flex-1">
            <CopyBlock
              label={t("command")}
              value={`claude mcp add --transport http ${slug} ${address}`}
            />
          </span>
          <>
            {tx("{command} in Claude Code › Authenticate", {
              command: <code className="font-mono text-xs">/mcp</code>,
            })}
          </>
        </Steps>
      ) : app === "cursor" ? (
        <Steps>
          <OutLink
            key="add"
            href={`cursor://anysphere.cursor-deeplink/mcp/install?${new URLSearchParams(
              { name: slug, config: btoa(JSON.stringify(config)) },
            )}`}
          >
            {t("Add to Cursor")}
          </OutLink>
          <>{t("Connect")}</>
        </Steps>
      ) : (
        <CopyBlock
          label={t("settings")}
          value={JSON.stringify({ mcpServers: { [slug]: config } }, null, 2)}
        />
      )}
    </div>
  );
}
