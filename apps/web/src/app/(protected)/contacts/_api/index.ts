import type {
  TCrmCreateContactRequest,
  TCrmUpdateContactRequest,
} from "@palaloe/contracts";
import { useQuery, useMutation, keepPreviousData } from "@tanstack/react-query";
import { api, getParams, type TListParams } from "@/utils/api";
import type { ContactRow } from "../_types/contact";

export const useGetContacts = (params: TListParams) => {
  return useQuery({
    queryKey: ["contacts", params],
    queryFn: async () => {
      const { data } = await api.get(`/crm/contacts?${getParams(params)}`);
      return data;
    },
    // Filter and page changes keep the current rows on screen instead of flashing a skeleton.
    placeholderData: keepPreviousData,
  });
};

export const getContactById = async (
  id: string,
): Promise<ContactRow | null> => {
  const { data } = await api.get(`/crm/contacts/${encodeURIComponent(id)}`);
  return (data?.content as ContactRow) ?? null;
};

export const useCreateContact = () => {
  return useMutation({
    mutationFn: async (payload: TCrmCreateContactRequest) => {
      const { data } = await api.post("/crm/contacts", payload);
      return data;
    },
  });
};

export const useUpdateContact = () => {
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: { id: string } & TCrmUpdateContactRequest) => {
      const { data } = await api.put(`/crm/contacts/${id}`, payload);
      return data;
    },
  });
};

export const useDeleteContact = () => {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.delete(`/crm/contacts/${id}`);
      return data;
    },
  });
};

export const getContactsForExport = async (params: TListParams) => {
  const { data } = await api.get(
    `/crm/contacts?${getParams({ ...params, rows: 999999, page: 1 })}`,
  );
  return data?.content?.entries || [];
};
