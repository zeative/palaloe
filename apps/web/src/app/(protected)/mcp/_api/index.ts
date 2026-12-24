import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/utils/api";
import type { TResponse } from "@palaloe/contracts";

export type McpKeyStatus = "ACTIVE" | "REVOKED" | "EXPIRED";

export type McpDomain = {
  id: string;
  label: string;
  description: string;
  datasets: string[];
  tools: string[];
};

export type McpKey = {
  id: string;
  name: string;
  keyPrefix: string;
  domains: string[];
  allowPii: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  createdBy: { id: string; fullName: string } | null;
  status: McpKeyStatus;
  usage: { calls7d: number; errors7d: number };
};

export type McpKeyWithSecret = { key: McpKey; secret: string };

export type McpUsageLog = {
  id: string;
  tool: string;
  arguments: Record<string, unknown> | null;
  status: "OK" | "ERROR";
  durationMs: number;
  rowCount: number | null;
  errorMessage: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
};

export type McpUsageLogPage = {
  entries: McpUsageLog[];
  totalData: number;
  totalPage: number;
};

// Reads and optimistic writes must share these exact keys, or a flip silently misses the cache.
export const MCP_KEYS_KEY = ["mcp-keys"] as const;
export const MCP_CATALOG_KEY = ["mcp-catalog"] as const;
export const mcpLogsKey = (id: string | null, page: number) =>
  ["mcp-key-logs", id, page] as const;

export const useGetMcpCatalog = () =>
  useQuery({
    queryKey: MCP_CATALOG_KEY,
    queryFn: async () =>
      (await api.get<TResponse<{ domains: McpDomain[] }>>("/crm/mcp/catalog"))
        .data,
    staleTime: Infinity,
  });

export const useGetMcpKeys = () =>
  useQuery({
    queryKey: MCP_KEYS_KEY,
    queryFn: async () =>
      (await api.get<TResponse<McpKey[]>>("/crm/mcp/keys")).data,
  });

export const useGetMcpKeyLogs = (id: string | null, page: number) =>
  useQuery({
    queryKey: mcpLogsKey(id, page),
    queryFn: async () =>
      (
        await api.get<TResponse<McpUsageLogPage>>(
          `/crm/mcp/keys/${id}/logs?page=${page}&rows=20`,
        )
      ).data,
    enabled: !!id,
    placeholderData: keepPreviousData,
  });

export const useCreateMcpKey = () =>
  useMutation({
    mutationFn: async (payload: {
      name: string;
      domains: string[];
      allowPii: boolean;
      expiresInDays: number | null;
    }) =>
      (await api.post<TResponse<McpKeyWithSecret>>("/crm/mcp/keys", payload))
        .data,
  });

export const useUpdateMcpKey = () =>
  useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: {
      id: string;
      name?: string;
      domains?: string[];
      allowPii?: boolean;
    }) =>
      (await api.patch<TResponse<McpKey>>(`/crm/mcp/keys/${id}`, payload)).data,
  });

export const useRegenerateMcpKey = () =>
  useMutation({
    mutationFn: async (id: string) =>
      (
        await api.post<TResponse<McpKeyWithSecret>>(
          `/crm/mcp/keys/${id}/regenerate`,
        )
      ).data,
  });

export const useRevokeMcpKey = () =>
  useMutation({
    mutationFn: async (id: string) =>
      (await api.post<TResponse<McpKey>>(`/crm/mcp/keys/${id}/revoke`)).data,
  });
