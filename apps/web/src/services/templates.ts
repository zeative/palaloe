import { t } from "@/i18n";
import { mediaSrc } from "@/utils/media-url";
import type { TCrmSaveTemplateRequest } from "@palaloe/contracts";
import { useQuery, useMutation } from "@tanstack/react-query";
import { api } from "@/utils/api";

export const useGetTemplates = () => {
  return useQuery({
    queryKey: ["broadcast-templates"],
    queryFn: async () => {
      const { data } = await api.get("/crm/broadcast-templates");
      return data;
    },
  });
};

export const useGetTemplateById = (id: string) => {
  return useQuery({
    queryKey: ["broadcast-templates", id],
    queryFn: async () => {
      const { data } = await api.get(`/crm/broadcast-templates/${id}`);
      return data;
    },
    enabled: !!id,
  });
};

export const useCreateTemplate = () => {
  return useMutation({
    mutationFn: async (payload: TCrmSaveTemplateRequest) => {
      const { data } = await api.post("/crm/broadcast-templates", payload);
      return data;
    },
  });
};

export const useUpdateTemplate = () => {
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: { id: string } & TCrmSaveTemplateRequest) => {
      const { data } = await api.put(`/crm/broadcast-templates/${id}`, payload);
      return data;
    },
  });
};

export const useDeleteTemplate = () => {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.delete(`/crm/broadcast-templates/${id}`);
      return data;
    },
  });
};

export const useSubmitTemplate = () => {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post(`/crm/broadcast-templates/${id}/submit`);
      return data;
    },
  });
};

export const useSyncTemplate = () => {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.post(`/crm/broadcast-templates/${id}/sync`);
      return data;
    },
  });
};

type HeaderUpload = { uploadUrl: string; url: string };

// The API hands out a one-time upload URL and the file goes straight to storage,
// so a large video never passes through the API. Meta's own copy (the "handle")
// is made by the API when the template is submitted.
export const useUploadHeaderMedia = () => {
  return useMutation({
    mutationFn: async ({
      file,
      headerType,
    }: {
      file: File;
      headerType?: string;
    }) => {
      const { data } = await api.post(
        "/crm/broadcast-templates/upload-header",
        {
          fileName: file.name,
          contentType: file.type,
          size: file.size,
          headerType,
        },
      );
      const upload: HeaderUpload | undefined = data?.content ?? data;
      if (!upload?.uploadUrl)
        throw new Error(t("Couldn't get an upload link. Try again."));
      const put = await fetch(mediaSrc(upload.uploadUrl) as string, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!put.ok)
        throw new Error(
          t("The file didn't reach storage ({status}). Try again.", {
            status: put.status,
          }),
        );
      return { url: upload.url, handle: "" };
    },
  });
};
