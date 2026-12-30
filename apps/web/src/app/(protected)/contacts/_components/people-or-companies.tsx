"use client";

import { usePathname, useRouter } from "next/navigation";
import { Segmented } from "@/components/ui/segmented";
import { t } from "@/i18n";

/** The two lists of whom the shop deals with, a press apart, beside their name. */
export function PeopleOrCompanies({ className }: { className?: string }) {
  const router = useRouter();
  const isCompanies = usePathname().startsWith("/companies");
  return (
    <Segmented
      label={t("What to list")}
      value={isCompanies ? "/companies" : "/contacts"}
      onChange={(url) => router.push(url)}
      className={className}
      options={[
        { value: "/contacts", label: t("People") },
        { value: "/companies", label: t("Companies") },
      ]}
    />
  );
}
