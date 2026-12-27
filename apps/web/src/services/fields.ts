import {
  type TAddFieldRequest,
  type TChangeFieldRequest,
  type TField,
  type TFieldOrderRequest,
  type TFieldSubject,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "@/utils/api";
import { onError, recordKeys } from "./records";

const { crm } = apiUrl;
const NONE: TField[] = [];

/** The shop's own fields, of contacts, companies and deals. */
export const useAllFields = () =>
  useQuery({
    queryKey: recordKeys.fields,
    queryFn: () => request<TField[]>("get", crm.fields),
    staleTime: 60_000,
  });
export const useFields = (subject: TFieldSubject): TField[] =>
  (useAllFields().data ?? NONE).filter((field) => field.subject === subject);

export function useFieldActions() {
  const client = useQueryClient();
  const all = {
    onError,
    onSettled: () => {
      for (const queryKey of [
        recordKeys.fields,
        ["contacts"],
        recordKeys.companies,
        recordKeys.deals,
      ])
        void client.invalidateQueries({ queryKey });
    },
  };
  return {
    add: useMutation({
      mutationFn: (field: TAddFieldRequest) =>
        request<TField>("post", crm.fields, field),
      ...all,
    }),
    change: useMutation({
      mutationFn: ({ id, ...field }: { id: string } & TChangeFieldRequest) =>
        request<null>("put", crm.fieldById(id), field),
      ...all,
    }),
    order: useMutation({
      mutationFn: (order: TFieldOrderRequest) =>
        request<null>("put", crm.fieldOrder, order),
      onMutate: ({ ids }) => {
        const at = (id: string) =>
          ids.includes(id) ? ids.indexOf(id) : ids.length;
        client.setQueryData<TField[]>(recordKeys.fields, (now) =>
          now?.toSorted((a, b) =>
            a.subject === b.subject ? at(a.id) - at(b.id) : 0,
          ),
        );
      },
      ...all,
    }),
    remove: useMutation({
      mutationFn: (id: string) => request<null>("delete", crm.fieldById(id)),
      ...all,
    }),
  };
}
