"use client";

import { Icon } from "@/components/icon";
import { useAddChannel } from "@/components/onboarding/add-channel";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { CONNECTION_GUIDE, EXTRA_CONNECTIONS } from "@/constants/connections";
import { connectionOf, useConnections } from "@/services/connections";
import { useOnboarding } from "@/services/onboarding";

/** What the rest of the app can use: the shop itself, files, email. */
export function Extras() {
  const { data: onboarding } = useOnboarding();
  // Which one it is, for the owner; the team sees that there is one.
  const { data: connections } = useConnections();
  const setUp = useAddChannel((state) => state.setUp);
  if (!onboarding) return null;
  return (
    <section className="mx-auto w-full max-w-[47rem] px-(--gutter) pt-8 pb-12">
      <h2 className="text-sm font-semibold">Other services</h2>
      <ul>
        {EXTRA_CONNECTIONS.map((id) => {
          const { label, logo, gives } = CONNECTION_GUIDE[id];
          const on = onboarding.features[id];
          const { name, problem } = connectionOf(connections, id) ?? {};
          return (
            <li key={id} className="flex items-center gap-4 py-4">
              <span
                className={
                  on
                    ? "border-input/70 grid size-13 shrink-0 place-items-center rounded-2xl border"
                    : "texture-dots border-input text-subtle-foreground grid size-13 shrink-0 place-items-center rounded-2xl border border-dashed"
                }
              >
                <Icon icon={logo} className="size-6" aria-hidden />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <h3 className="font-display truncate text-[1.0625rem] leading-6 font-bold tracking-[-0.02em]">
                  {label}
                </h3>
                <p className="text-muted-foreground truncate text-sm">
                  {(on && name) || gives}
                </p>
              </div>
              {problem ? (
                <Status shape="failed">
                  <span className="max-sm:sr-only">Needs a look</span>
                </Status>
              ) : on ? (
                <Status shape="done">
                  <span className="max-sm:sr-only">Connected</span>
                </Status>
              ) : null}
              <Button variant="outline" size="xs" onClick={() => setUp(id)}>
                {on || problem ? "Manage" : "Connect"}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
