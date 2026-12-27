import {
  MOST_LINKS,
  type TChangeDetectorRequest,
  type TDetector,
  type TDetectorState,
  type TLinkFound,
  type TLinksFound,
  apiUrl,
} from "@palaloe/contracts";
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useChecks } from "@/services/scans";
import { type TApiError, request } from "@/utils/api";

const { crm } = apiUrl;
const KEY = ["detectors"] as const;

/** Who else is asked about links and files. */
export const useDetectors = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TDetectorState[]>("get", crm.detectors),
  });

export function useChangeDetector() {
  const client = useQueryClient();
  return useMutation<
    TDetectorState[],
    TApiError,
    { id: TDetector } & TChangeDetectorRequest
  >({
    mutationFn: ({ id, ...data }) =>
      request<TDetectorState[]>("put", crm.detectorById(id), data),
    onSuccess: (data) => {
      client.setQueryData(KEY, data);
      // Whether links are asked about at all, and what was said before.
      for (const queryKey of [["checks"], ["link"]])
        void client.invalidateQueries({ queryKey });
    },
  });
}

// --- Links ------------------------------------------------------------------------

type TWaiting = {
  link: string;
  resolve: (found: TLinkFound) => void;
  reject: (error: unknown) => void;
};
let waiting: TWaiting[] = [];
const TOGETHER_MS = 30;
const LONGEST = 2048;

/** A chat has many links and draws them at once: they are asked about together. */
function askAbout(link: string): Promise<TLinkFound> {
  return new Promise((resolve, reject) => {
    waiting.push({ link, resolve, reject });
    if (waiting.length === 1) setTimeout(flush, TOGETHER_MS);
  });
}

async function flush() {
  const all = waiting;
  waiting = [];
  for (let from = 0; from < all.length; from += MOST_LINKS) {
    const some = all.slice(from, from + MOST_LINKS);
    const links = some.map(({ link }) => link);
    request<TLinksFound>("post", crm.links, { links }).then(
      (found) =>
        some.forEach(({ link, resolve }) =>
          resolve(found[link] ?? { look: null }),
        ),
      (error) => some.forEach(({ reject }) => reject(error)),
    );
  }
}

const about = (link: string, isAsked: boolean) => ({
  queryKey: ["link", link],
  queryFn: () => askAbout(link),
  enabled: isAsked && link.length <= LONGEST,
  staleTime: 30 * 60_000,
  retry: false,
});

/** What others know of a customer's link; nothing while nobody else is asked. */
export function useLinkFound(link: string, isTheirs: boolean) {
  const { data: checks } = useChecks();
  const isAsked = isTheirs && !!checks?.links && checks.asksAboutLinks;
  return useQuery(about(link, isAsked)).data;
}

export function useLinksFound(links: string[]): Map<string, TLinkFound> {
  const { data: checks } = useChecks();
  const isAsked = !!checks?.links && checks.asksAboutLinks;
  return useQueries({
    queries: links.map((link) => about(link, isAsked)),
    combine: (all) =>
      new Map(
        all.flatMap(({ data }, i) =>
          data ? [[links[i]!, data] as const] : [],
        ),
      ),
  });
}
