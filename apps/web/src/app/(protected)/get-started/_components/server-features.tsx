"use client";

import type { TOnboarding } from "@palaloe/contracts";
import Link from "next/link";
import { useAddChannel } from "@/components/onboarding/add-channel";
import { StatusGlyph } from "@/components/status";
import { EXTRA_CONNECTIONS } from "@/constants/connections";

const TITLE: Record<(typeof EXTRA_CONNECTIONS)[number], string> = {
  store: "Your store's orders",
  storage: "Photos and files",
  email: "Password reset by email",
};

const ACTION =
  "tap text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded text-xs focus-visible:ring-2 focus-visible:outline-none";

function Row({
  title,
  on,
  children,
}: {
  title: string;
  on: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex h-10 items-center gap-3 border-b text-sm last:border-b-0">
      <StatusGlyph shape={on ? "done" : "draft"} />
      <span className="min-w-0 flex-1 truncate">
        {title}
        <span className="sr-only">{on ? ", on" : ", off"}</span>
      </span>
      {children}
    </li>
  );
}

/** What a shop can do without for now, each with its keys one click away. */
export function ServerFeatures({
  data: { features },
  hasPrivacyPolicy,
}: {
  data: TOnboarding;
  hasPrivacyPolicy: boolean;
}) {
  const setUp = useAddChannel((state) => state.setUp);
  return (
    <section className="px-(--gutter) pt-7">
      <h2 className="flex h-8 items-center text-sm font-semibold">
        Add when you need it
      </h2>
      <ul>
        {EXTRA_CONNECTIONS.map((id) => (
          <Row key={id} title={TITLE[id]} on={features[id]}>
            <button
              type="button"
              onClick={() => setUp(id)}
              aria-label={`${features[id] ? "Change" : "Connect"}: ${TITLE[id]}`}
              className={ACTION}
            >
              {features[id] ? "Change" : "Connect"}
            </button>
          </Row>
        ))}
        <Row title="Privacy policy page" on={hasPrivacyPolicy}>
          <Link
            href={hasPrivacyPolicy ? "/privacy-policy" : "/appearance"}
            className={ACTION}
          >
            {hasPrivacyPolicy ? "View" : "Add"}
          </Link>
        </Row>
      </ul>
    </section>
  );
}
