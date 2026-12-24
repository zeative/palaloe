"use client";

import { Icon } from "@iconify/react";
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
import { signOut } from "@/services/account";
import LogoutDialog from "./logout-dialog";

const THEME_OPTIONS: {
  value: TThemePreference;
  label: string;
  icon: string;
}[] = [
  { value: "light", label: "Light", icon: "lucide:sun" },
  { value: "dark", label: "Dark", icon: "lucide:moon" },
  { value: "system", label: "Match system", icon: "lucide:monitor" },
];

/** Your picture at the foot of the rail: profile, appearance, sign out. */
export function AccountMenu() {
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
            className="focus-visible:ring-sidebar-ring/70 mt-1 shrink-0 rounded-full transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:outline-none"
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
                icon="lucide:circle-user-round"
                className="size-4"
                aria-hidden
              />
              Profile
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/change-password">
              <Icon icon="lucide:key-round" className="size-4" aria-hidden />
              Change password
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Icon icon="lucide:sun-moon" className="size-4" aria-hidden />
              Appearance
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
          <DropdownMenuItem asChild>
            <a href={REPOSITORY} target="_blank" rel="noreferrer">
              <Icon icon="lucide:code" className="size-4" aria-hidden />
              Source code
            </a>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setLogoutOpen(true)}>
            <Icon icon="lucide:log-out" className="size-4" aria-hidden />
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
