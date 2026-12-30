"use client";

import {
  LANGUAGES,
  LANGUAGE_CODES,
  type TLanguage,
  type TResponse,
  type TUser,
  apiUrl,
} from "@palaloe/contracts";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LANGUAGE_COOKIE } from "@/constants/brand";
import { language } from "@/i18n";
import { PROXY_PREFIX, call, getError } from "@/utils/api";

const YEAR_S = 365 * 24 * 60 * 60;

/** On this browser: for the pages before signing in. */
function keepHere(next: TLanguage) {
  document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=${YEAR_S}; samesite=lax`;
}

/** Yours, wherever you sign in. The page is loaded anew: every word on it is another. */
export async function chooseLanguage(next: TLanguage) {
  try {
    await call<TResponse<TUser>>("patch", `${PROXY_PREFIX}${apiUrl.auth.me}`, {
      language: next,
    });
    keepHere(next);
    if (next !== language()) window.location.reload();
  } catch (error) {
    toast.error(getError(error).message);
  }
}

/** One of them, each by its own name. */
export function LanguageSelect({
  value,
  unset,
  label,
  onChange,
}: {
  value: TLanguage | null;
  /** What it is called when there is none. Left out, one has to be chosen. */
  unset?: string;
  label: string;
  onChange: (next: TLanguage | null) => void;
}) {
  return (
    <Select
      value={value ?? "none"}
      onValueChange={(next) =>
        onChange(next === "none" ? null : (next as TLanguage))
      }
    >
      <SelectTrigger aria-label={label} className="w-52 max-w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {unset ? <SelectItem value="none">{unset}</SelectItem> : null}
        {LANGUAGE_CODES.map((code) => (
          <SelectItem key={code} value={code} lang={code}>
            {LANGUAGES[code]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** At the foot of a page in the middle of nothing, most often before signing in. */
export function LanguageLinks({ isSignedIn }: { isSignedIn: boolean }) {
  const choose = (next: string) => {
    if (isSignedIn) return void chooseLanguage(next as TLanguage);
    keepHere(next as TLanguage);
    window.location.reload();
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="hover:text-foreground focus-visible:ring-ring/50 touch:py-3 rounded-sm focus-visible:ring-2 focus-visible:outline-none">
        {LANGUAGES[language()]}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuRadioGroup value={language()} onValueChange={choose}>
          {LANGUAGE_CODES.map((code) => (
            <DropdownMenuRadioItem key={code} value={code} lang={code}>
              {LANGUAGES[code]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
