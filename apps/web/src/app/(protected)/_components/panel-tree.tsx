"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAgents } from "@/app/(protected)/ai-agents/_components/agent-parts";
import { nameOf } from "@/app/(protected)/knowledgebase/_components/actions";
import { useKnowledgeList } from "@/app/(protected)/knowledgebase/_components/api";
import { AgentFace } from "@/components/agent-face";
import {
  CAMPAIGN_STATUS,
  type Campaign,
  SENDING,
  type TSendChannel,
  reachedCount,
} from "@/components/campaigns/shared";
import { Icon } from "@/components/icon";
import { StatusGlyph } from "@/components/status";
import {
  goesToMeta,
  statusOf,
  type Template,
} from "@/components/templates/shared";
import { WORKSPACE_AREAS } from "@/app/(protected)/_constants/nav";
import { AI_PROVIDER_INFO, parseModelRef } from "@palaloe/contracts";
import { inWords, t } from "@/i18n";
import { useAiProviders } from "@/services/ai-providers";
import { useGetBroadcasts } from "@/services/campaigns";
import { useGetTemplates } from "@/services/templates";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { formatDate, nf, percent } from "@/utils/format";

/**
 * The side panel of an area whose pages hold things: every page with the
 * latest things on it, like the channels of a server. The page opens all of
 * them, a thing opens itself, "+" makes a new one.
 */

/** How many of a group are listed; the rest are on its page. */
const SHOWN = 7;

export function PanelLink({
  href,
  glyph,
  label,
  note,
  active,
  muted,
  inside,
  end,
}: {
  href: string;
  glyph: React.ReactNode;
  label: string;
  /** At the end, in a few characters. */
  note?: React.ReactNode;
  active: boolean;
  /** Switched off, or over. */
  muted?: boolean;
  /** A thing on the page above it. */
  inside?: boolean;
  /** Its own button, over the right end of the row. */
  end?: React.ReactNode;
}) {
  return (
    <li className={cn("relative", inside && "pl-4")}>
      <Link
        prefetch={false}
        href={href}
        title={label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "focus-visible:ring-sidebar-ring/50 flex h-8 items-center gap-2.5 rounded-lg px-2 text-sm transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none",
          active
            ? "bg-background text-foreground shadow-lift dark:bg-sidebar-accent font-medium"
            : muted
              ? "text-subtle-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
              : "text-foreground/80 hover:bg-sidebar-accent/60 hover:text-foreground",
        )}
      >
        <span className="grid w-5 shrink-0 place-items-center">{glyph}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {note ? (
          <span className="text-subtle-foreground text-2xs shrink-0 font-normal tabular-nums">
            {note}
          </span>
        ) : null}
      </Link>
      {end}
    </li>
  );
}

/** Pages that belong together, under what they are about. */
export const Segment = ({
  name,
  children,
}: {
  /** Left out where one is enough. */
  name?: string;
  children: React.ReactNode;
}) => (
  <section aria-label={name} className="not-first:mt-5">
    {name ? (
      <h2 className="text-subtle-foreground flex h-7 items-center px-2 text-xs font-medium">
        {name}
      </h2>
    ) : null}
    {children}
  </section>
);

/** A page as a row like any other, with what is on it listed under it. */
function Group({
  title,
  href,
  icon,
  add,
  total = 0,
  shown = 0,
  children,
}: {
  title: string;
  href: string;
  icon: string;
  /** Left out for whoever may not. */
  add?: { href: string; label: string } | false;
  total?: number;
  shown?: number;
  children?: React.ReactNode;
}) {
  const here = usePathname() === href;
  return (
    <ul className="mt-px flex flex-col gap-px" aria-label={title}>
      <PanelLink
        href={href}
        active={here}
        glyph={glyph(here ? icon.replace("-linear", "-bold") : icon)}
        label={title}
        end={
          add ? (
            <Link
              prefetch={false}
              href={add.href}
              aria-label={add.label}
              title={add.label}
              className="text-subtle-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-sidebar-ring/50 absolute top-1 right-1 grid size-6 place-items-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <Icon icon="solar:add-linear" className="size-4" aria-hidden />
            </Link>
          ) : null
        }
      />
      {children}
      {total > shown && shown > 0 ? (
        <li>
          <Link
            prefetch={false}
            href={href}
            className="text-subtle-foreground hover:text-foreground focus-visible:ring-sidebar-ring/50 flex h-7 items-center rounded-lg pl-[3.375rem] text-xs focus-visible:ring-2 focus-visible:outline-none"
          >
            {t("{n} more", { n: total - shown })}
          </Link>
        </li>
      ) : null}
    </ul>
  );
}

const glyph = (icon: string) => (
  <Icon icon={icon} className="size-[1.125rem]" aria-hidden />
);

/** The pages of the AI with nothing listed under them. */
const SETTINGS = inWords(
  () =>
    WORKSPACE_AREAS()
      .find(({ id }) => id === "ai")
      ?.items.filter(({ url }) =>
        ["/ai-chats", "/ai-calls", "/ai-tools", "/ai-models"].includes(url),
      ) ?? [],
);

export function AiTree() {
  const pathname = usePathname();
  const may = useMay();
  const agents = [...(useAgents().data?.content?.entries ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const list = { page: 1, rows: SHOWN, search: "", status: null };
  const documents = useKnowledgeList({ type: "DOCUMENT", ...list }).data;
  const faqs = useKnowledgeList({ type: "FAQ", ...list }).data;
  const { data: providers } = useAiProviders();
  const runsOn = parseModelRef(providers?.defaultModel ?? "");
  return (
    <>
      {may("ai") ? (
        <Group
          title={t("Agents")}
          href="/ai-agents"
          icon="solar:bot-linear"
          add={
            may("ai", "edit") && {
              href: "/ai-agents/new",
              label: t("New agent"),
            }
          }
          total={agents.length}
          shown={Math.min(agents.length, SHOWN)}
        >
          {agents.slice(0, SHOWN).map((agent) => (
            <PanelLink
              inside
              key={agent.id}
              href={`/ai-agents/${agent.id}`}
              active={pathname === `/ai-agents/${agent.id}`}
              glyph={
                <AgentFace seed={agent.id} on={agent.isActive} size={20} />
              }
              label={agent.name}
              muted={!agent.isActive}
            />
          ))}
        </Group>
      ) : null}
      {may("knowledge") ? (
        <Segment name={t("Knowledge")}>
          <Group
            title={t("Documents")}
            href="/knowledgebase/documents"
            icon="solar:book-2-linear"
            add={
              may("knowledge", "edit") && {
                href: "/knowledgebase/documents/new",
                label: t("New document"),
              }
            }
            total={documents?.totalData}
            shown={documents?.entries.length}
          >
            {documents?.entries.map((entry) => {
              const href = `/knowledgebase/documents/${entry.id}`;
              return (
                <PanelLink
                  inside
                  key={entry.id}
                  href={href}
                  active={pathname === href}
                  glyph={glyph("solar:document-text-linear")}
                  label={nameOf(entry)}
                  muted={!entry.isActive}
                  note={
                    entry.vectorStatus === "FAILED" ? (
                      <StatusGlyph shape="failed" className="size-3.5" />
                    ) : entry.isActive ? null : (
                      t("Off")
                    )
                  }
                />
              );
            })}
          </Group>
          <Group
            title={t("FAQs")}
            href="/knowledgebase/faqs"
            icon="solar:question-circle-linear"
            add={
              may("knowledge", "edit") && {
                href: "/knowledgebase/faqs?new=1",
                label: t("New FAQ"),
              }
            }
            total={faqs?.totalData}
            shown={faqs?.entries.length}
          >
            {faqs?.entries.map((entry) => (
              <PanelLink
                inside
                key={entry.id}
                href={`/knowledgebase/faqs#${entry.id}`}
                active={false}
                glyph={glyph("solar:chat-round-line-linear")}
                label={nameOf(entry)}
                muted={!entry.isActive}
              />
            ))}
          </Group>
        </Segment>
      ) : null}
      {may("ai") ? (
        <Segment name={t("Settings")}>
          <ul className="flex flex-col gap-px">
            {SETTINGS().map(({ url, title, icon, iconOn }) => (
              <PanelLink
                key={url}
                href={url}
                active={pathname === url}
                glyph={glyph(pathname === url ? iconOn : icon)}
                label={title}
                note={
                  url !== "/ai-models" ? null : providers &&
                    !providers.ready ? (
                    <span className="bg-brand block size-2 rounded-full" />
                  ) : runsOn ? (
                    runsOn.provider === "custom" ? (
                      t("Own")
                    ) : (
                      AI_PROVIDER_INFO[runsOn.provider].name
                    )
                  ) : null
                }
              />
            ))}
          </ul>
        </Segment>
      ) : null}
    </>
  );
}

const listOf = <T,>(data: unknown): T[] => {
  const content = (data as { content?: T[] } | undefined)?.content ?? data;
  return Array.isArray(content) ? (content as T[]) : [];
};

/** In a few characters: when it goes, how far it is, how many read it. */
function campaignNote(campaign: Campaign, receipts: boolean) {
  const sent = reachedCount(campaign);
  if (campaign.status === "QUEUED" && campaign.scheduledAt)
    return formatDate(campaign.scheduledAt);
  if (campaign.status === "COMPLETED")
    return receipts && sent > 0
      ? `${percent(campaign.readCount, sent)}%`
      : nf.format(sent);
  if (sent > 0)
    return `${nf.format(sent)}/${nf.format(campaign.totalRecipients)}`;
  return null;
}

export function SendTree({ channel }: { channel: TSendChannel }) {
  const pathname = usePathname();
  const mayAdd = useMay()("campaigns", "edit");
  const { type, receipts } = SENDING()[channel];
  const mine = <T extends { channel?: { type: string } | null }>(items: T[]) =>
    items.filter((item) => (item.channel?.type ?? type) === type);
  const campaigns = mine(
    listOf<Campaign>(useGetBroadcasts({ platform: type }).data),
  );
  const templates = mine(listOf<Template>(useGetTemplates().data));
  const base = `/${channel}`;
  return (
    <>
      <Group
        title={t("Campaigns")}
        href={`${base}/campaigns`}
        icon="solar:megaphone-linear"
        add={
          mayAdd && {
            href: `${base}/campaigns/create`,
            label: t("New campaign"),
          }
        }
        total={campaigns.length}
        shown={Math.min(campaigns.length, SHOWN)}
      >
        {campaigns.slice(0, SHOWN).map((campaign) => {
          const href = `${base}/campaigns/${campaign.id}`;
          const { shape } =
            CAMPAIGN_STATUS()[campaign.status] ?? CAMPAIGN_STATUS().DRAFT;
          return (
            <PanelLink
              inside
              key={campaign.id}
              href={href}
              active={pathname === href}
              glyph={<StatusGlyph shape={shape} />}
              label={campaign.name}
              note={campaignNote(campaign, receipts)}
              muted={campaign.status === "CANCELED"}
            />
          );
        })}
      </Group>
      <Group
        title={t("Templates")}
        href={`${base}/templates`}
        icon="solar:panels-top-left-linear"
        add={
          mayAdd && {
            href: `${base}/templates/create`,
            label: t("New template"),
          }
        }
        total={templates.length}
        shown={Math.min(templates.length, SHOWN)}
      >
        {templates.slice(0, SHOWN).map((template) => {
          const href = `${base}/templates/${template.id}`;
          const { shape, tone } = statusOf(template.status);
          return (
            <PanelLink
              inside
              key={template.id}
              href={href}
              active={pathname.startsWith(href)}
              glyph={
                goesToMeta(template) ? (
                  <StatusGlyph shape={shape} tone={tone} />
                ) : (
                  glyph("solar:chat-round-line-linear")
                )
              }
              label={template.displayName || template.name}
            />
          );
        })}
      </Group>
    </>
  );
}
