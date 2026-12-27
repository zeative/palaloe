import {
  type TAddCompanyRequest,
  type TChangeCompanyRequest,
  type TCompany,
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
import { onError, recordKeys } from "./records";

const { crm } = apiUrl;

/** Who contacts work for or buy for. */
export const useCompanies = (
  params: { search?: string; page?: number; rows?: number },
  enabled = true,
) => {
  const query = new URLSearchParams(getParams(params));
  if (params.search) query.set("search", params.search);
  return useQuery({
    queryKey: [...recordKeys.companies, "list", params],
    queryFn: () => request<TPage<TCompany>>("get", `${crm.companies}?${query}`),
    placeholderData: keepPreviousData,
    enabled,
  });
};

export const useCompany = (id: string) =>
  useQuery({
    queryKey: recordKeys.company(id),
    queryFn: () => request<TCompany>("get", crm.companyById(id)),
    retry: false,
  });

export function useCompanyActions() {
  const client = useQueryClient();
  const onSettled = () => {
    void client.invalidateQueries({ queryKey: recordKeys.companies });
    // Its name is on its people and its deals.
    void client.invalidateQueries({ queryKey: ["contacts"] });
    void client.invalidateQueries({ queryKey: recordKeys.deals });
  };
  return {
    add: useMutation({
      mutationFn: (company: TAddCompanyRequest) =>
        request<TCompany>("post", crm.companies, company),
      onError,
      onSettled,
    }),
    change: useMutation({
      mutationFn: ({
        id,
        ...changes
      }: { id: string } & TChangeCompanyRequest) =>
        request<TCompany>("put", crm.companyById(id), changes),
      onMutate: ({ id, fields, ...changes }) => {
        client.setQueryData<TCompany>(recordKeys.company(id), (now) =>
          now
            ? ({
                ...now,
                ...changes,
                fields: { ...now.fields, ...fields },
              } as TCompany)
            : now,
        );
      },
      onError,
      onSettled,
    }),
    remove: useMutation({
      mutationFn: (id: string) => request<null>("delete", crm.companyById(id)),
      onError,
      onSettled,
    }),
  };
}

/** The one with this name, when there is one. */
export function useFindCompany() {
  return async (name: string): Promise<TCompany | undefined> => {
    const query = new URLSearchParams({ search: name, rows: "20" });
    const { entries } = await request<TPage<TCompany>>(
      "get",
      `${crm.companies}?${query}`,
    );
    return entries.find((one) => one.name.toLowerCase() === name.toLowerCase());
  };
}
