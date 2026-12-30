"use client";

import Link from "next/link";
import { useState } from "react";
import LogoutDialog from "@/app/(protected)/_components/logout-dialog";
import { useChannelEntries } from "@/app/(protected)/_components/channel-entries";
import {
  WaitingCount,
  useWaiting,
} from "@/app/(protected)/_components/waiting";
import {
  CHANNEL_AREAS,
  GUIDE_AREA,
  SETTINGS_AREA,
  type TNavItem,
  WORKSPACE_AREAS,
  groupsOf,
  isOpen,
  openArea,
} from "@/app/(protected)/_constants/nav";
import { AccountTag } from "@/components/account-tag";
import { useFind } from "@/components/find";
import { Icon } from "@/components/icon";
import { LanguageSelect, chooseLanguage } from "@/components/language";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { useAddChannel } from "@/components/onboarding/add-channel";
import { Page } from "@/components/page";
import { type TThemePreference, useTheme } from "@/components/theme";
import { Badge } from "@/components/ui/badge";
import { Segmented } from "@/components/ui/segmented";
import { REPOSITORY } from "@/constants/brand";
import { CHANNEL_PLATFORM, PLATFORM_META } from "@/constants/platforms";
import { inWords, language, t } from "@/i18n";
import { useAddedChannels } from "@/services/channels";
import { signOut } from "@/services/account";
import { GUIDE_STEPS, stepsDone, useOnboarding } from "@/services/onboarding";
import { useUpdates } from "@/services/updates";
import { useAuth, useMay } from "@/stores/auth";
import { useSite } from "@/stores/site";
import { cn } from "@/utils/classname";

const itemsOf = (id: string) =>
  WORKSPACE_AREAS().find((area) => area.id === id)?.items ?? [];

const THEMES = inWords((): { value: TThemePreference; label: string }[] => [
  { value: "light", label: t("Light") },
  { value: "dark", label: t("Dark") },
  { value: "system", label: t("System") },
]);

/** On the picture at the top, so not once more in the list. */
const PROFILE = "/profile";

/** Everything the tab bar has no room for, by name. A phone's page. */
export function Menu() {
  const { showGithub } = useSite().shown;
  const { user } = useAuth();
  const may = useMay();
  const { preference, setTheme } = useTheme();
  const setFinding = useFind((s) => s.setOpen);
  const { data: updates } = useUpdates();
  const { data: onboarding } = useOnboarding();
  const [leaving, setLeaving] = useState(false);
  const isSetUp = onboarding
    ? stepsDone(onboarding) === GUIDE_STEPS.length
    : true;
  const settings = SETTINGS_AREA().items.filter(
    (item) =>
      item.url !== PROFILE &&
      (item.url !== GUIDE_AREA().items[0].url || !isSetUp) &&
      isOpen(item, may),
  );
  const open = (ids: string[]) =>
    ids.flatMap(itemsOf).filter((item) => isOpen(item, may));
  const shop = open(["automations", "dashboard", "snippets"]);
  const ai = open(["ai"]);

  return (
    <Page
      title={t("Menu")}
      barClassName="bg-sidebar/90"
      className="bg-sidebar gap-6 px-(--gutter) pt-1 pb-8"
    >
      <Link
        href={PROFILE}
        className="flex items-center gap-3 active:opacity-60"
      >
        <ContactAvatar name={user.fullName} size={52} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-base font-semibold">
            {user.fullName}
          </span>
          <span className="text-muted-foreground truncate text-sm">
            {user.email}
          </span>
        </span>
        <Chevron />
      </Link>

      <button
        type="button"
        onClick={() => setFinding(true)}
        className="bg-card shadow-panel text-muted-foreground flex h-12 items-center gap-3 rounded-2xl px-4 text-left text-[0.9375rem] active:opacity-60"
      >
        <Icon
          icon="solar:magnifier-linear"
          className="size-5 shrink-0"
          aria-hidden
        />
        {t("Find a setting")}
      </button>

      <Channels />

      {shop.length > 0 ? (
        <Group>
          {shop.map((item) => (
            <Row key={item.url} item={item} />
          ))}
        </Group>
      ) : null}

      {ai.length > 0 ? (
        <Group name="AI">
          {ai.map((item) => (
            <Row key={item.url} item={item} />
          ))}
        </Group>
      ) : null}

      {groupsOf(settings).map(({ name, items }) => (
        <Group key={name} name={name}>
          {items.map((item) => (
            <Row
              key={item.url}
              item={item}
              note={
                item.url === "/updates" && updates?.isNew
                  ? updates.latest
                  : null
              }
            />
          ))}
          {name === t("You") ? (
            <>
              <li className="flex min-h-14 items-center gap-3 pr-2 pl-4">
                <Label icon="solar:moon-stars-linear">{t("Theme")}</Label>
                <Segmented
                  label={t("Theme")}
                  options={THEMES()}
                  value={preference}
                  onChange={setTheme}
                />
              </li>
              <li className="flex min-h-14 items-center gap-3 pr-2 pl-4">
                <Label icon="solar:global-linear">{t("Language")}</Label>
                <LanguageSelect
                  value={language()}
                  label={t("Language")}
                  onChange={(next) => next && void chooseLanguage(next)}
                />
              </li>
            </>
          ) : null}
        </Group>
      ))}

      <Group>
        {showGithub ? (
          <li>
            <a
              href={REPOSITORY}
              target="_blank"
              rel="noreferrer"
              className={ROW}
            >
              <Label icon="tabler:brand-github">{t("Source code")}</Label>
              <Icon
                icon="solar:arrow-right-up-linear"
                className="text-subtle-foreground size-4"
                aria-hidden
              />
            </a>
          </li>
        ) : null}
        <li>
          <button
            type="button"
            className={cn(ROW, "text-destructive")}
            onClick={() => setLeaving(true)}
          >
            <Label icon="solar:logout-2-linear">{t("Sign out")}</Label>
          </button>
        </li>
      </Group>
      <LogoutDialog
        open={leaving}
        onOpenChange={setLeaving}
        onConfirm={() => void signOut()}
      />
    </Page>
  );
}

const ROW =
  "active:bg-accent focus-visible:bg-accent flex min-h-12 w-full items-center gap-3 px-4 text-left focus-visible:outline-none";

const Chevron = () => (
  <Icon
    icon="solar:alt-arrow-right-linear"
    className="text-subtle-foreground size-4 shrink-0"
    aria-hidden
  />
);

const Label = ({ icon, children }: { icon: string; children: string }) => (
  <>
    <Icon icon={icon} className="size-5 shrink-0" aria-hidden />
    <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{children}</span>
  </>
);

function Group({
  name,
  children,
}: {
  name?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={name}>
      {name ? (
        <h2 className="text-muted-foreground mb-2 px-1 text-xs font-medium">
          {name}
        </h2>
      ) : null}
      <ul className="bg-card shadow-panel divide-y overflow-hidden rounded-2xl">
        {children}
      </ul>
    </section>
  );
}

const Row = ({ item, note }: { item: TNavItem; note?: string | null }) => (
  <li>
    <Link href={item.url} prefetch={false} className={ROW}>
      <Label icon={item.icon}>{item.title}</Label>
      {note ? <Badge variant="brand">{note}</Badge> : null}
      <Chevron />
    </Link>
  </li>
);

/** The ones someone added, by their logos, and a place for the next. */
function Channels() {
  const added = useAddedChannels();
  const waitingIn = useWaiting();
  const pick = useAddChannel((s) => s.pick);
  const may = useMay();
  const entries = useChannelEntries().filter(({ area }) => openArea(area, may));
  const canAdd =
    added.length < CHANNEL_AREAS().length && may("connections", "edit");
  if (entries.length === 0 && !canAdd) return null;
  const tile =
    "flex w-full flex-col items-center gap-1.5 text-center text-2xs font-medium active:opacity-60 focus-visible:outline-none focus-visible:underline";
  const box =
    "bg-card shadow-panel relative grid size-14 place-items-center rounded-2xl";
  return (
    <section aria-label={t("Channels")}>
      <h2 className="text-muted-foreground mb-2 px-1 text-xs font-medium">
        {t("Channels")}
      </h2>
      <ul className="grid grid-cols-4 gap-x-2 gap-y-4">
        {entries.map(({ key, area, href, title, accountId }) => (
          <li key={key}>
            <Link
              href={may("inbox") ? href : openArea(area, may)!.items[0].url}
              prefetch={false}
              className={tile}
            >
              <span className={box}>
                <Icon
                  icon={PLATFORM_META[CHANNEL_PLATFORM[area.channel!]].logo}
                  className="size-7"
                  aria-hidden
                />
                <WaitingCount
                  waiting={waitingIn(area, accountId)}
                  className="ring-sidebar absolute -top-1 -right-1 h-4.5 min-w-4.5 ring-2"
                />
                <AccountTag
                  accountId={accountId}
                  size="mini"
                  className="absolute right-1 bottom-1"
                />
              </span>
              <span className="w-full truncate">{title}</span>
            </Link>
          </li>
        ))}
        {canAdd ? (
          <li>
            <button type="button" onClick={pick} className={tile}>
              <span
                className={cn(
                  box,
                  "border-input border border-dashed bg-transparent shadow-none",
                )}
              >
                <Icon icon="solar:add-linear" className="size-6" aria-hidden />
              </span>
              {t("Add")}
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
