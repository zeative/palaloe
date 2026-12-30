"use client";

import {
  type TCrmKnowledgeFile,
  type TCrmPage,
  apiUrl,
} from "@palaloe/contracts";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { t } from "@/i18n";
import {
  getAllKnowledgeDocument,
  getKnowledgeDocument,
} from "@/services/knowledge-document";
import type { TKnowledgeDocumentResponse } from "@/services/knowledge-document/types";
import { useMay } from "@/stores/auth";
import { type TApiError, request } from "@/utils/api";

export type KnowledgeType = "DOCUMENT" | "FAQ";
// DISABLED: the entry is switched off and has no vectors, so the AI can't retrieve it.
export type VectorStatus = "PENDING" | "INDEXED" | "FAILED" | "DISABLED";

export type KnowledgeEntry = {
  id: string;
  type: KnowledgeType;
  title: string;
  question: string;
  content: string;
  files: TCrmKnowledgeFile[];
  isActive: boolean;
  chunkCount: number;
  url: string | null;
  readAt: string | null;
  readProblem: string | null;
  vectorStatus: VectorStatus;
  createdAt: string;
  updatedAt: string;
};

export type KnowledgePage = {
  entries: KnowledgeEntry[];
  totalData: number;
  totalPage: number;
};

export const KB_KEY = ["knowledgebase"] as const;

function toEntry(d: TKnowledgeDocumentResponse): KnowledgeEntry {
  const status = d.vectorStatus as VectorStatus;
  return {
    id: d.id,
    type: d.type,
    title: d.title,
    question: d.question || d.title,
    content: d.content ?? "",
    files: d.files ?? [],
    isActive: d.isActive,
    chunkCount: d.chunkCount ?? 0,
    url: d.url ?? null,
    readAt: d.readAt ?? null,
    readProblem: d.readProblem ?? null,
    vectorStatus:
      status === "INDEXED" || status === "FAILED" || status === "DISABLED"
        ? status
        : "PENDING",
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

// Indexing runs in the background with no job handle, so poll the list: fast at first, then back off.
function pollDelay(pendingSince: number) {
  const elapsed = Date.now() - pendingSince;
  if (elapsed < 30_000) return 3_000;
  if (elapsed < 120_000) return 6_000;
  return 15_000;
}

export function useKnowledgeList(params: {
  type: KnowledgeType;
  page: number;
  rows: number;
  search: string;
  status: VectorStatus | null;
}) {
  const pendingSince = useRef<number | null>(null);
  const { type, page, rows, search, status } = params;

  const enabled = useMay()("knowledge");
  return useQuery({
    enabled,
    queryKey: [...KB_KEY, type, { page, rows, search, status }],
    queryFn: async (): Promise<KnowledgePage> => {
      const res = await getAllKnowledgeDocument({
        page,
        rows,
        filters: status ? { type, vectorStatus: status } : { type },
        searchFilters: search ? { title: search, content: search } : undefined,
        // Stable order: sorting by updatedAt would reshuffle rows every time indexing finishes.
        orderKey: "createdAt",
        orderRule: "desc",
      });
      const c = res.content;
      return {
        entries: (c?.entries ?? []).map(toEntry),
        totalData: c?.totalData ?? 0,
        totalPage: Math.max(1, c?.totalPage ?? 1),
      };
    },
    placeholderData: keepPreviousData,
    refetchInterval: (query) => {
      const pending = query.state.data?.entries.some(
        (e) => e.vectorStatus === "PENDING",
      );
      if (!pending) {
        pendingSince.current = null;
        return false;
      }
      pendingSince.current ??= Date.now();
      return pollDelay(pendingSince.current);
    },
  });
}

/** One of them; asks again while the AI is still reading it. */
export const useKnowledgeEntry = (id: string) =>
  useQuery({
    queryKey: [...KB_KEY, "one", id],
    queryFn: async (): Promise<KnowledgeEntry | null> => {
      const { content } = await getKnowledgeDocument(id);
      return content ? toEntry(content) : null;
    },
    retry: 1,
    refetchInterval: (query) =>
      query.state.data?.vectorStatus === "PENDING" ? 3_000 : false,
  });

/** What is on a page of the web, before it is added. */
export const useLookAtPage = () =>
  useMutation<TCrmPage, TApiError, string>({
    mutationFn: (url) =>
      request("post", apiUrl.crm.knowledgePage, { url: url.trim() }),
  });

export function formatWib(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function errorMessage(e: unknown, fallback: string) {
  const msg = (e as { message?: string } | null)?.message;
  return msg && msg !== t("Something went wrong") ? msg : fallback;
}

export function fieldErrors(e: unknown): { field: string; message: string }[] {
  const errors = (e as { errors?: unknown } | null)?.errors;
  return Array.isArray(errors)
    ? errors.filter((x) => x && typeof x.field === "string")
    : [];
}
