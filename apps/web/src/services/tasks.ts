import {
  type TAddTaskRequest,
  type TChangeTaskRequest,
  type TTask,
  type TTaskCounts,
  type TTaskQuery,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMay } from "@/stores/auth";
import { request } from "@/utils/api";
import { startOfDay } from "@/utils/due";
import { onError, recordKeys, refresh } from "./records";

const { crm } = apiUrl;
const list = (query: TTaskQuery) => [...recordKeys.tasks, "list", query];

export const useTasks = (query: TTaskQuery, enabled = true) => {
  const may = useMay();
  return useQuery({
    queryKey: list(query),
    queryFn: () =>
      request<TTask[]>(
        "get",
        `${crm.tasks}?${new URLSearchParams(query as Record<string, string>)}`,
      ),
    enabled: enabled && may("tasks"),
  });
};

/** How many of yours are late or due today, for the mark on the rail. */
export const useTaskCounts = () => {
  const may = useMay();
  return useQuery({
    queryKey: recordKeys.taskCounts,
    queryFn: () => {
      const query = new URLSearchParams({
        from: startOfDay(0).toISOString(),
        to: startOfDay(1).toISOString(),
      });
      return request<TTaskCounts>("get", `${crm.taskCounts}?${query}`);
    },
    enabled: may("tasks"),
    // One becomes late without anyone doing a thing.
    refetchInterval: 60_000,
  });
};

export function useTaskActions() {
  const client = useQueryClient();
  const settled = (task: TTask | null | undefined) =>
    refresh(client, {
      contactId: task?.contact?.id,
      dealId: task?.deal?.id,
    });
  return {
    add: useMutation({
      mutationFn: (task: TAddTaskRequest) =>
        request<TTask>("post", crm.tasks, task),
      onError,
      onSettled: settled,
    }),
    change: useMutation({
      mutationFn: ({ id, ...changes }: { id: string } & TChangeTaskRequest) =>
        request<TTask>("put", crm.taskById(id), changes),
      onMutate: ({ id, isDone, ...changes }) => {
        // It stays where it is with its tick, until the list is asked for again.
        client.setQueriesData<TTask[]>(
          { queryKey: [...recordKeys.tasks, "list"] },
          (tasks) =>
            tasks?.map((task) =>
              task.id === id
                ? ({
                    ...task,
                    ...changes,
                    ...(isDone === undefined
                      ? {}
                      : { doneAt: isDone ? new Date().toISOString() : null }),
                  } as TTask)
                : task,
            ),
        );
      },
      onError,
      onSettled: settled,
    }),
    remove: useMutation({
      mutationFn: ({ id }: TTask) => request<null>("delete", crm.taskById(id)),
      onError,
      onSettled: (_data, _error, task) => settled(task),
    }),
  };
}
