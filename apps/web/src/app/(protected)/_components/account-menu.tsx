"use client";

import { Icon } from "@/components/icon";
import { LANGUAGES, LANGUAGE_CODES, type TLanguage } from "@palaloe/contracts";
import Link from "next/link";
import { useState } from "react";
import { type TThemePreference, useTheme } from "@/components/theme";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { starsOf } from "@/components/github-star";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { chooseLanguage } from "@/components/language";
import {
  isSilent,
  useNotificationPrefs,
} from "@/components/notifications/notification-prefs";
import { REPOSITORY } from "@/constants/brand";
import { inWords, language, t } from "@/i18n";
import { useAuth, useMay } from "@/stores/auth";
import { useSite } from "@/stores/site";
import { signOut } from "@/services/account";
import { GUIDE_STEPS, stepsDone, useOnboarding } from "@/services/onboarding";
import { GUIDE_AREA, isOpen } from "../_constants/nav";
import LogoutDialog from "./logout-dialog";

const THEME_OPTIONS = inWords(
  (): {
    value: TThemePreference;
    label: string;
    icon: string;
  }[] => [
    { value: "light", label: t("Light"), icon: "solar:sun-2-linear" },
    { value: "dark", label: t("Dark"), icon: "solar:moon-linear" },
    { value: "system", label: t("Match system"), icon: "solar:monitor-linear" },
  ],
);

const Note = ({ children }: { children: React.ReactNode }) => (
  <span className="text-muted-foreground ml-auto text-xs tabular-nums">
    {children}
  </span>
);

/** Your picture at the foot of the rail: what is yours, and what is rarely opened. */
export function AccountMenu() {
  const { stars, shown } = useSite();
  const { user } = useAuth();
  const may = useMay();
  const isQuiet = isSilent(useNotificationPrefs()[0]);
  const { data: onboarding } = useOnboarding();
  const done = onboarding ? stepsDone(onboarding) : GUIDE_STEPS.length;
  const [guide] = GUIDE_AREA().items;
  const { preference, setTheme } = useTheme();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const name = user.fullName;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t("Account menu for {name}", { name })}
            title={name}
            className="focus-visible:ring-sidebar-ring/50 mt-1 shrink-0 rounded-full transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:outline-none"
          >
            <ContactAvatar name={name} size={28} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="end" className="w-56">
          <DropdownMenuLabel className="flex flex-col">
            <span className="truncate text-sm font-semibold">{name}</span>
            <span className="text-muted-foreground truncate text-xs font-normal">
              {user.email}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/profile">
              <Icon
                icon="solar:user-circle-linear"
                className="size-4"
                aria-hidden
              />
              {t("Profile")}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/profile/sign-in">
              <Icon
                icon="solar:key-minimalistic-linear"
                className="size-4"
                aria-hidden
              />
              {t("Sign-in")}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/profile/notifications">
              <Icon
                icon={isQuiet ? "solar:bell-off-linear" : "solar:bell-linear"}
                className="size-4"
                aria-hidden
              />
              {t("Notifications")}
              {isQuiet ? <Note>{t("off")}</Note> : null}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Icon
                icon="solar:moon-stars-linear"
                className="size-4"
                aria-hidden
              />
              {t("Theme")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
              <DropdownMenuRadioGroup
                value={preference}
                onValueChange={(value) => setTheme(value as TThemePreference)}
              >
                {THEME_OPTIONS().map((option) => (
                  <DropdownMenuRadioItem
                    key={option.value}
                    value={option.value}
                  >
                    <Icon icon={option.icon} className="size-4" aria-hidden />
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Icon icon="solar:global-linear" className="size-4" aria-hidden />
              {t("Language")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
              <DropdownMenuRadioGroup
                value={language()}
                onValueChange={(next) => void chooseLanguage(next as TLanguage)}
              >
                {LANGUAGE_CODES.map((code) => (
                  <DropdownMenuRadioItem key={code} value={code} lang={code}>
                    {LANGUAGES[code]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {done < GUIDE_STEPS.length && isOpen(guide, may) ? (
            <DropdownMenuItem asChild>
              <Link href={guide.url}>
                <Icon icon={guide.icon} className="size-4" aria-hidden />
                {guide.title}
                <Note>
                  {done}/{GUIDE_STEPS.length}
                </Note>
              </Link>
            </DropdownMenuItem>
          ) : null}
          {shown.showGithub ? (
            <DropdownMenuItem asChild>
              <a href={REPOSITORY} target="_blank" rel="noreferrer">
                <Icon
                  icon="tabler:brand-github"
                  className="size-4"
                  aria-hidden
                />
                {t("Source code")}
                {stars === null ? null : <Note>{starsOf(stars)}</Note>}
              </a>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setLogoutOpen(true)}>
            <Icon icon="solar:logout-2-linear" className="size-4" aria-hidden />
            {t("Sign out")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LogoutDialog
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        onConfirm={() => void signOut()}
      />
    </>
  );
}
