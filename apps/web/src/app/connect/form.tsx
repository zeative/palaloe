"use client";

import {
  MCP_FEATURES,
  type TMcpAccess,
  type TMcpAsk,
  type TMcpLevel,
} from "@palaloe/contracts";
import { useState } from "react";
import { FormAlert } from "@/app/(auth)/_components/form-parts";
import { Icon } from "@/components/icon";
import { ProofDialog } from "@/components/proof-dialog";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { FEATURE_META, LEVEL_LABEL } from "@/constants/features";
import { inWords, t } from "@/i18n";
import { useAnswerApp } from "@/services/mcp";
import { cn } from "@/utils/classname";

const LEVELS = inWords(
  () =>
    [
      { value: "view", label: t("View only") },
      { value: "edit", label: t("View and edit") },
    ] as const,
);

export function ConnectForm({
  ask,
  access,
  email,
}: {
  ask: TMcpAsk;
  /** As far as their role goes. */
  access: TMcpAccess;
  email: string;
}) {
  const open = MCP_FEATURES.filter((feature) => access[feature] !== "none");
  const canEdit = open.some((feature) => access[feature] === "edit");
  const [level, setLevel] = useState<TMcpLevel>(canEdit ? "edit" : "view");
  const answer = useAnswerApp();
  // Stays busy until the app has the page.
  const isDone = answer.isPending || answer.isSuccess;
  const says = answer.variables?.level ?? null;
  return (
    <form
      className="flex flex-col gap-5"
      aria-busy={isDone}
      onSubmit={(event) => {
        event.preventDefault();
        answer.mutate({ ask, level });
      }}
    >
      <FormAlert>
        {open.length === 0
          ? t("Your role has nothing it could open")
          : (answer.error?.message ?? null)}
      </FormAlert>
      {canEdit ? (
        <Segmented
          label={t("How far it may go")}
          options={LEVELS()}
          value={level}
          onChange={setLevel}
          disabled={isDone}
          className="w-full *:flex-1 *:justify-center"
        />
      ) : null}
      <ul className="grid grid-cols-2 gap-x-3 gap-y-2.5">
        {open.map((feature) => {
          const { label, icon } = FEATURE_META()[feature];
          const isEdit = level === "edit" && access[feature] === "edit";
          return (
            <li key={feature} className="flex items-center gap-2 text-sm">
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-md transition-colors",
                  isEdit
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground",
                )}
              >
                <Icon icon={icon} className="size-3.5" aria-hidden />
              </span>
              <span className="min-w-0 leading-tight">{label}</span>
              <span className="sr-only">
                {LEVEL_LABEL()[isEdit ? "edit" : "view"]}
              </span>
            </li>
          );
        })}
      </ul>
      {level === "edit" && access.inbox === "edit" ? (
        <p className="text-muted-foreground text-xs">
          {t("It can write to customers as you.")}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <Button
          type="submit"
          className="w-full"
          isLoading={isDone && says !== null}
          disabled={isDone || open.length === 0}
        >
          {t("Connect")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          isLoading={isDone && says === null}
          disabled={isDone}
          onClick={() => answer.mutate({ ask, level: null })}
        >
          {t("Cancel")}
        </Button>
      </div>
      <p className="text-subtle-foreground truncate text-center text-xs">
        {email}
      </p>
      <ProofDialog />
    </form>
  );
}
