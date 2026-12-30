"use client";

import { Icon } from "@/components/icon";
import { useAddChannel } from "@/components/onboarding/add-channel";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { CONNECTION_GUIDE, EXTRA_CONNECTIONS } from "@/constants/connections";
import { t } from "@/i18n";
import { connectionOf, useConnections } from "@/services/connections";
import { useOnboarding } from "@/services/onboarding";
import { ROW, ROW_NAME } from "./account-row";

/** What the rest of the app can use: the shop itself, files, email. */
export function Extras() {
  const { data: onboarding } = useOnboarding();
  // Which one it is, for the owner; the team sees that there is one.
  const { data: connections } = useConnections();
  const setUp = useAddChannel((state) => state.setUp);
  if (!onboarding) return null;
  return (
    <section className="mx-auto w-full max-w-[47rem] px-(--gutter) pt-8 pb-12">
      <h2 className="text-sm font-semibold">{t("Other services")}</h2>
      <ul>
        {EXTRA_CONNECTIONS.map((id) => {
          const { label, logo, gives } = CONNECTION_GUIDE()[id];
          const on = onboarding.features[id];
          const { name, problem } = connectionOf(connections, id) ?? {};
          return (
            <li key={id} className={ROW}>
              <span
                className={
                  on
                    ? "border-input/70 grid size-13 shrink-0 place-items-center rounded-2xl border"
                    : "texture-dots border-input text-subtle-foreground grid size-13 shrink-0 place-items-center rounded-2xl border border-dashed"
                }
              >
                <Icon icon={logo} className="size-6" aria-hidden />
              </span>
              <div className="flex min-w-0 flex-col">
                <h3 className={ROW_NAME}>{label}</h3>
                <p className="text-muted-foreground truncate text-sm">
                  {(on && name) || gives}
                </p>
              </div>
              {problem ? (
                <Status shape="failed">
                  <span className="max-sm:sr-only">{t("Needs a look")}</span>
                </Status>
              ) : on ? (
                <Status shape="done">
                  <span className="max-sm:sr-only">{t("Connected")}</span>
                </Status>
              ) : (
                <span />
              )}
              <Button
                variant="outline"
                size="xs"
                className="w-full"
                onClick={() => setUp(id)}
              >
                {on || problem ? t("Manage") : t("Connect")}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
