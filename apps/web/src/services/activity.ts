import {
  type TActivityGroup,
  type TActivityPage,
  apiUrl,
} from "@palaloe/contracts";
import { useInfiniteQuery } from "@tanstack/react-query";
import { request } from "@/utils/api";

/** Who did what, newest first, a page at a time. */
export const useActivity = (only: {
  group: TActivityGroup | "";
  who: string;
}) =>
  useInfiniteQuery({
    queryKey: ["activity", only],
    // It is about what just happened, too.
    staleTime: 0,
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams(
        Object.entries({ ...only, before: pageParam }).filter(
          ([, value]) => value,
        ),
      );
      return request<TActivityPage>("get", `${apiUrl.activity.root}?${query}`);
    },
    getNextPageParam: ({ next }) => next,
  });
