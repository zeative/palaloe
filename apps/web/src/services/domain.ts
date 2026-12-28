import {
  OWNER,
  type TDomain,
  type TDomainRequest,
  type TFoundAddress,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useAuth, useMay } from "@/stores/auth";
import { type TApiError, request } from "@/utils/api";

const KEY = ["domain"];

/** Where this install is reached; watched until a new name works. */
export function useDomain() {
  const may = useMay();
  return useQuery({
    queryKey: KEY,
    queryFn: () => request<TDomain>("get", apiUrl.domain.root),
    enabled: may("app"),
    refetchInterval: ({ state: { data } }) =>
      data?.state === "record" || data?.state === "certificate" ? 4_000 : false,
  });
}

export function useDomainActions() {
  const client = useQueryClient();
  const onSuccess = (domain: TDomain) => client.setQueryData(KEY, domain);
  return {
    set: useMutation<TDomain, TApiError, string>({
      mutationFn: (host) =>
        request("put", apiUrl.domain.root, {
          host,
          at: window.location.hostname,
        } satisfies TDomainRequest),
      onSuccess,
    }),
    remove: useMutation<TDomain, TApiError>({
      mutationFn: () => request("delete", apiUrl.domain.root),
      onSuccess,
    }),
    /** The one in the address bar, from now on. */
    use: useMutation<TDomain, TApiError>({
      mutationFn: () => tell(true),
      onSuccess,
    }),
  };
}

/** Nothing the API knows already, and nothing only this machine can open. */
const isNews = ({ from, address, isReached }: TDomain) =>
  window.location.protocol === "https:" &&
  (address === window.location.origin
    ? !isReached
    : from === null || from === "found");

/**
 * Tells the API where the owner has it open. Whoever runs the server gave it an
 * address there already; nobody has to type it in here once more.
 */
export function useNoteAddress() {
  const { data: domain } = useDomain();
  const isOwner = useAuth().user.role === OWNER;
  const client = useQueryClient();
  const isTold = useRef(false);
  useEffect(() => {
    if (!domain || !isOwner || isTold.current || !isNews(domain)) return;
    isTold.current = true;
    // Asked again the next time the app is opened.
    tell()
      .then((known) => {
        // The guide and the connections show it too.
        void client.invalidateQueries({
          predicate: ({ queryKey }) => queryKey[0] !== KEY[0],
        });
        client.setQueryData(KEY, known);
      })
      .catch(() => undefined);
  }, [domain, isOwner, client]);
}

async function tell(isChosen?: boolean) {
  const nonce = crypto.randomUUID();
  // The path platforms deliver to: it may lead elsewhere than the pages do.
  const answer = await fetch(`${apiUrl.crm.hello}?nonce=${nonce}`)
    .then((response) => (response.ok ? response.text() : ""))
    .catch(() => "");
  return request<TDomain>("put", apiUrl.domain.found, {
    origin: window.location.origin,
    nonce,
    answer: answer.slice(0, 200),
    isChosen,
  } satisfies TFoundAddress);
}
