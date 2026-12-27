"use client";

import type { TTask } from "@palaloe/contracts";
import { useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Filters, FilterTabs } from "@/components/filters";
import { Icon } from "@/components/icon";
import { useTeam } from "@/components/inbox/handler";
import { Page } from "@/components/page";
import { AddTask, TaskRow } from "@/components/records/tasks";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/hooks/use-now";
import { useTasks } from "@/services/tasks";
import { useAuth, useCanEdit } from "@/stores/auth";
import { type TDueGroup, groupOf } from "@/utils/due";
import { cn } from "@/utils/classname";

const GROUPS: [TDueGroup, string][] = [
  ["late", "Late"],
  ["today", "Today"],
  ["tomorrow", "Tomorrow"],
  ["week", "This week"],
  ["later", "Later"],
  ["none", "Some day"],
];

/** What there is to do, by when. */
export function TasksView() {
  const { user } = useAuth();
  const canEdit = useCanEdit();
  const team = useTeam();
  const now = new Date(useNow());
  const [whose, setWhose] = useState<"mine" | "all">("mine");
  const [state, setState] = useState<"open" | "done">("open");
  const { data, isLoading, isError, refetch, isFetching } = useTasks({
    ...(whose === "mine" ? { who: user.id } : {}),
    done: state === "done" ? "true" : "false",
  });
  const tasks = data ?? [];
  const groups: [string, string, TTask[]][] =
    state === "done"
      ? [["done", "", tasks]]
      : GROUPS.map(([group, name]) => [
          group,
          name,
          tasks.filter((task) => groupOf(task, now) === group),
        ]);

  return (
    <Page
      busy={isFetching && !isLoading}
      toolbar={
        <Filters>
          {team.length > 1 ? (
            <>
              <FilterTabs
                label="Whose"
                value={whose}
                onChange={setWhose}
                options={[
                  { value: "mine", label: "Mine" },
                  { value: "all", label: "Everyone's" },
                ]}
              />
              <span
                aria-hidden
                className="bg-input mx-1.5 h-4 w-px shrink-0 max-md:mx-0"
              />
            </>
          ) : null}
          <FilterTabs
            label="Which"
            value={state}
            onChange={setState}
            options={[
              { value: "open", label: "To do" },
              { value: "done", label: "Done" },
            ]}
          />
        </Filters>
      }
    >
      <div className="mx-auto flex w-full max-w-[47rem] flex-1 flex-col gap-5 px-(--gutter) pt-3 pb-16">
        {canEdit && state === "open" ? (
          <AddTask autoFocus={false} className="border-b pb-1" />
        ) : null}
        {isError && !data ? (
          <ErrorState
            title="Couldn't load the tasks"
            onRetry={() => void refetch()}
          />
        ) : isLoading ? (
          <div aria-busy="true" className="flex flex-col gap-4 pt-2">
            {["w-1/2", "w-2/3", "w-2/5"].map((width) => (
              <Skeleton key={width} className={cn("h-4", width)} />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={<Icon icon="solar:check-circle-bold-duotone" aria-hidden />}
            title={state === "done" ? "Nothing done yet" : "All caught up"}
          />
        ) : (
          groups.map(([group, name, all]) =>
            all.length > 0 ? (
              <section key={group} aria-label={name || "Done"}>
                {name ? (
                  <h2
                    className={cn(
                      "mb-1 text-xs font-medium",
                      group === "late"
                        ? "text-destructive"
                        : "text-muted-foreground",
                    )}
                  >
                    {name}
                    <span className="text-subtle-foreground ml-1.5 font-normal tabular-nums">
                      {all.length}
                    </span>
                  </h2>
                ) : null}
                <ul className="flex flex-col">
                  {all.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      underDay={group === "today" || group === "tomorrow"}
                    />
                  ))}
                </ul>
              </section>
            ) : null,
          )
        )}
      </div>
    </Page>
  );
}
