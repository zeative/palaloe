import {
  type TContactFill,
  type TCrmBulkContactsRequest,
  type TCrmBulkResult,
  type TCrmContact,
  type TCrmUpdateContactRequest,
  type TPage,
  apiUrl,
} from "@palaloe/contracts";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { getParams, request } from "@/utils/api";
import { inboxKeys, patchContact } from "@/services/inbox/cache";
import { onError, recordKeys, refresh } from "./records";

const { crm } = apiUrl;

export const useContact = (id: string) =>
  useQuery({
    queryKey: recordKeys.contact(id),
    queryFn: () => request<TCrmContact>("get", crm.contactById(id)),
    retry: false,
  });

/** A few contacts by any part of who they are, to pick one from. */
export const useFindContacts = (search: string, enabled: boolean) =>
  useQuery({
    queryKey: ["contacts", "find", search],
    queryFn: async () => {
      const query = getParams({
        rows: 20,
        ...(search ? { searchFilters: { name: search } } : {}),
      });
      return (
        await request<TPage<TCrmContact>>("get", `${crm.contacts}?${query}`)
      ).entries;
    },
    placeholderData: keepPreviousData,
    enabled,
  });

/** The people of one company. */
export const usePeopleOf = (companyId: string) =>
  useQuery({
    queryKey: ["contacts", "of-company", companyId],
    queryFn: () =>
      request<TPage<TCrmContact>>(
        "get",
        `${crm.contacts}?${getParams({
          rows: 100,
          filters: { company: companyId },
          orderKey: "name",
          orderRule: "asc",
        })}`,
      ),
  });

/** Changes one thing about someone, seen at once and wherever they are on screen. */
export function useChangeContact() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...changes
    }: { id: string } & TCrmUpdateContactRequest) =>
      request<TCrmContact>("put", crm.contactById(id), changes),
    onMutate: ({ id, fields, companyId, ...changes }) => {
      void companyId;
      client.setQueryData<TCrmContact>(recordKeys.contact(id), (now) =>
        now
          ? ({
              ...now,
              ...changes,
              fields: { ...now.fields, ...fields },
            } as TCrmContact)
          : now,
      );
      patchContact(client, id, changes as Partial<TCrmContact>);
    },
    onSuccess: (contact) => {
      client.setQueryData(recordKeys.contact(contact.id), contact);
      patchContact(client, contact.id, contact);
    },
    onError: (error, { id }) => {
      onError(error);
      void client.invalidateQueries({ queryKey: recordKeys.contact(id) });
      void client.invalidateQueries({ queryKey: inboxKeys.all });
    },
    onSettled: (_data, _error, { id }) => {
      void client.invalidateQueries({ queryKey: ["contacts"] });
      void client.invalidateQueries({ queryKey: ["labels"] });
      refresh(client, { contactId: id });
    },
  });
}

/** One change to many of them: those named, or everyone the list's filters match. */
export function useChangeMany() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      query = "",
      ...data
    }: TCrmBulkContactsRequest & { query?: string }) =>
      request<TCrmBulkResult>("post", `${crm.contactsBulk}?${query}`, data),
    onError,
    onSettled: () => {
      for (const queryKey of [["contacts"], ["labels"], inboxKeys.all]) {
        void client.invalidateQueries({ queryKey });
      }
      refresh(client, {});
    },
  });
}

/** Has the AI read their chat. It changes nothing. */
export const useFillContact = () =>
  useMutation({
    mutationFn: (id: string) =>
      request<TContactFill | null>("post", crm.contactFill(id)),
  });
