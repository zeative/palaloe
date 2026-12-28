"use client";

import { Icon } from "@/components/icon";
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
import { REPOSITORY } from "@/constants/brand";
import { useAuth } from "@/stores/auth";
import { useSite } from "@/stores/site";
import { signOut } from "@/services/account";
import LogoutDialog from "./logout-dialog";

const THEME_OPTIONS: {
  value: TThemePreference;
  label: string;
  icon: string;
}[] = [
  { value: "light", label: "Light", icon: "solar:sun-2-linear" },
  { value: "dark", label: "Dark", icon: "solar:moon-linear" },
  { value: "system", label: "Match system", icon: "solar:monitor-linear" },
];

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
            aria-label={`Account menu for ${name}`}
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
              Profile
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/profile/sign-in">
              <Icon
                icon="solar:key-minimalistic-linear"
                className="size-4"
                aria-hidden
              />
              Sign-in
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Icon
                icon="solar:moon-stars-linear"
                className="size-4"
                aria-hidden
              />
              Theme
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
              <DropdownMenuRadioGroup
                value={preference}
                onValueChange={(value) => setTheme(value as TThemePreference)}
              >
                {THEME_OPTIONS.map((option) => (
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
          {showGithub ? (
            <DropdownMenuItem asChild>
              <a href={REPOSITORY} target="_blank" rel="noreferrer">
                <Icon icon="solar:code-linear" className="size-4" aria-hidden />
                Source code
              </a>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setLogoutOpen(true)}>
            <Icon icon="solar:logout-2-linear" className="size-4" aria-hidden />
            Sign out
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
