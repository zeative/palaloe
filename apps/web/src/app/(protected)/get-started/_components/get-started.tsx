"use client";

import type { TOnboarding } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { useState } from "react";
import { ErrorState } from "@/components/error-state";
import { OpenSampleShop } from "@/components/onboarding/sample-shop";
import { Notice, Page } from "@/components/page";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { inWords, t, tx } from "@/i18n";
import {
  GUIDE_STEPS,
  type TGuideStep,
  stepsDone,
  useGuide,
  useOnboarding,
} from "@/services/onboarding";
import { cn } from "@/utils/classname";
import { ServerFeatures } from "./server-features";
import { AiStep, ChannelStep, MessageStep, TeamStep } from "./steps";

const STEP = inWords(
  (): Record<TGuideStep, { title: string; optional?: boolean }> => ({
    channel: { title: t("Add a channel") },
    message: { title: t("Get your first message") },
    ai: { title: t("Let the AI answer"), optional: true },
    team: { title: t("Bring your team"), optional: true },
  }),
);

/** From an empty install to answering customers, one step open at a time. */
export function GetStarted({
  hasPrivacyPolicy,
}: {
  hasPrivacyPolicy: boolean;
}) {
  // The steps finish elsewhere: on the server, on a phone, in another tab.
  const { data, isError, refetch } = useOnboarding({ live: true });
  const { hidden, setHidden } = useGuide();
  const [picked, setPicked] = useState<TGuideStep | "none" | null>(null);

  if (!data)
    return (
      <Page narrow title={t("Get started")}>
        {isError ? (
          <ErrorState
            title={t("Couldn't load your progress")}
            onRetry={() => void refetch()}
          />
        ) : (
          <div aria-busy="true" aria-label={t("Loading your progress")}>
            {GUIDE_STEPS.map((step) => (
              <div
                key={step}
                className="flex h-12 items-center gap-3 border-b px-(--gutter)"
              >
                <Skeleton className="size-3.5 rounded-full" />
                <Skeleton className="h-3.5 w-40" />
              </div>
            ))}
          </div>
        )}
      </Page>
    );

  const done = stepsDone(data);
  const all = done === GUIDE_STEPS.length;
  // Follows the progress until someone opens a step themselves.
  const open = picked ?? GUIDE_STEPS.find((step) => !data.steps[step]);

  return (
    <Page
      narrow
      title={t("Get started")}
      meta={<Progress done={done} />}
      actions={
        all ? (
          <Button asChild size="sm">
            <Link href="/inbox">{t("Open the inbox")}</Link>
          </Button>
        ) : hidden ? null : (
          <Button
            variant="ghost"
            size="sm"
            // It has none on a phone; there the menu has it until it is done.
            className="max-md:hidden"
            onClick={() => setHidden(true)}
          >
            {t("Hide from the side bar")}
          </Button>
        )
      }
    >
      {data.sample.available ? (
        <Notice
          icon="solar:flask-bold-duotone"
          action={<OpenSampleShop size="xs" />}
        >
          <span className="font-medium">{t("Look around first?")}</span>{" "}
          <span className="text-muted-foreground">
            {t("Six made-up chats. Nothing is sent.")}
          </span>
        </Notice>
      ) : null}
      <ol>
        {GUIDE_STEPS.map((step) => (
          <StepRow
            key={step}
            {...STEP()[step]}
            done={data.steps[step]}
            open={open === step}
            onOpenChange={(isOpen) => setPicked(isOpen ? step : "none")}
          >
            <StepBody step={step} data={data} />
          </StepRow>
        ))}
      </ol>
      <ServerFeatures data={data} hasPrivacyPolicy={hasPrivacyPolicy} />
    </Page>
  );
}

function Progress({ done }: { done: number }) {
  const total = GUIDE_STEPS.length;
  return (
    <div className="ml-1.5 flex items-center gap-2.5">
      <div
        role="progressbar"
        aria-label={t("Steps done")}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="flex gap-0.5"
      >
        {GUIDE_STEPS.map((step, i) => (
          <span
            key={step}
            className={cn(
              "h-1 w-5 rounded-full transition-colors duration-(--duration-slow)",
              i < done ? "bg-success" : "bg-input",
            )}
          />
        ))}
      </div>
      <span className="text-subtle-foreground text-sm whitespace-nowrap tabular-nums max-sm:sr-only">
        {tx("{done} of {total} <hidden>done</hidden>", {
          done,
          total,
          hidden: (text) => <span className="sr-only">{text}</span>,
        })}
      </span>
    </div>
  );
}

function StepRow({
  title,
  optional,
  done,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  optional?: boolean;
  done: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <Collapsible asChild open={open} onOpenChange={onOpenChange}>
      <li className="border-b">
        <CollapsibleTrigger className="hover:bg-accent/45 focus-visible:bg-accent/60 flex h-12 w-full items-center gap-3 px-(--gutter) text-left transition-colors duration-(--duration-fast) focus-visible:outline-none">
          <StatusGlyph
            shape={done ? "done" : "draft"}
            className={cn("size-4", open && !done && "text-foreground")}
          />
          <span
            className={cn(
              "text-sm font-medium",
              done && !open && "text-muted-foreground",
            )}
          >
            {title}
            {done ? <span className="sr-only">, {t("done")}</span> : null}
          </span>
          {optional && !done ? (
            <span className="text-subtle-foreground text-sm">
              {t("optional")}
            </span>
          ) : null}
          <Icon
            icon="solar:alt-arrow-down-linear"
            className={cn(
              "text-subtle-foreground ml-auto size-4 shrink-0 transition-transform duration-(--duration-base)",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="px-(--gutter) pb-5 sm:pl-[calc(var(--gutter)+1.75rem)]">
          <div className="max-w-xl">{children}</div>
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}

function StepBody({ step, data }: { step: TGuideStep; data: TOnboarding }) {
  switch (step) {
    case "channel":
      return <ChannelStep />;
    case "message":
      return <MessageStep data={data} />;
    case "ai":
      return <AiStep data={data} />;
    case "team":
      return <TeamStep done={data.steps.team} />;
  }
}
