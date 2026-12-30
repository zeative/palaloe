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
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { chooseLanguage } from "@/components/language";
import { REPOSITORY } from "@/constants/brand";
import { inWords, language, t } from "@/i18n";
import { useAuth } from "@/stores/auth";
import { useSite } from "@/stores/site";
import { signOut } from "@/services/account";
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

/** Your picture at the foot of the rail: profile, appearance, sign out. */
export function AccountMenu() {
  const { showGithub } = useSite().shown;
  const { user } = useAuth();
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
          {showGithub ? (
            <DropdownMenuItem asChild>
              <a href={REPOSITORY} target="_blank" rel="noreferrer">
                <Icon icon="solar:code-linear" className="size-4" aria-hidden />
                {t("Source code")}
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
