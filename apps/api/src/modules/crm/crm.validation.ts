import {
  CRM_AGENT_TYPES,
  CRM_ANALYTICS_RANGES,
  CRM_CONVERSATION_QUEUES,
  CRM_CONVERSATION_STATUSES,
  CRM_KNOWLEDGE_TYPES,
  CRM_PLATFORMS,
  CRM_RECIPIENT_STATUSES,
  CRM_SNIPPET_CHANNELS,
  CRM_VECTOR_STATUSES,
} from "@palaloe/contracts";
import { z } from "zod";

/**
 * Query strings of Palaloe list endpoints. The web app sends filters
 * and search terms as JSON (`searchFilters`, `filters`). Each is parsed here
 * into plain values, so no raw Prisma operator ever reaches a query.
 */

/** A page of a list; anything unreadable falls back to the first ten rows. */
const PAGE = {
  page: z.coerce.number().int().min(1).catch(1),
  rows: z.coerce
    .number()
    .int()
    .min(1)
    .catch(10)
    .transform((rows) => Math.min(rows, 100)),
};

export const conversationListQuerySchema = z.object({
  channelId: z.string().trim().max(64).optional(),
  status: z.enum(CRM_CONVERSATION_STATUSES).optional(),
  platform: z.enum(CRM_PLATFORMS).optional(),
  queue: z.enum(CRM_CONVERSATION_QUEUES).optional(),
  /** With one person each, or with many. */
  kind: z.enum(["people", "groups"]).optional(),
  /** Those a role does not see, one by one: for the page of that role. */
  closedTo: z.string().trim().max(64).optional(),
  unread: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  search: z.string().trim().max(100).optional(),
  ...PAGE,
});
export type TConversationListQuery = z.infer<
  typeof conversationListQuerySchema
>;

export const conversationCountsQuerySchema = z.object({
  platform: z.enum(CRM_PLATFORMS).optional(),
  channelId: z.string().max(100).optional(),
});

const jsonRecord = z
  .string()
  .max(2000)
  .optional()
  .transform((value, ctx) => {
    if (!value) return {} as Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // fall through
    }
    ctx.addIssue({ code: "custom", message: "must be a JSON object" });
    return z.NEVER;
  });

const CONTACT_ORDER_KEYS = ["name", "lastUpdated", "createdAt"] as const;

export const contactListQuerySchema = z
  .object({
    searchFilters: jsonRecord,
    filters: jsonRecord,
    rangedFilters: z.string().max(2000).optional(),
    orderKey: z.enum(CONTACT_ORDER_KEYS).optional(),
    orderRule: z.enum(["asc", "desc"]).optional(),
    ...PAGE,
  })
  .transform(({ searchFilters, filters, orderKey, orderRule, page, rows }) => {
    // Every search key carries the same term; any string one will do.
    const term = Object.values(searchFilters).find(
      (value): value is string =>
        typeof value === "string" && value.trim() !== ""
    );
    const category =
      typeof filters.category === "string" &&
      (CRM_PLATFORMS as readonly string[]).includes(filters.category)
        ? (filters.category as (typeof CRM_PLATFORMS)[number])
        : undefined;
    const idIn = (value: unknown) =>
      typeof value === "string" && value ? value.slice(0, 64) : undefined;
    const tags =
      typeof filters.tags === "string"
        ? filters.tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean)
            .slice(0, 20)
        : [];
    return {
      search: term?.trim().slice(0, 100),
      category,
      stage: idIn(filters.stage),
      company: idIn(filters.company),
      owner: idIn(filters.owner),
      tags,
      orderKey: orderKey ?? "lastUpdated",
      orderRule: orderRule ?? "desc",
      page,
      rows,
    };
  });
export type TContactListQuery = z.infer<typeof contactListQuerySchema>;

export const companyListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  ...PAGE,
});
export type TCompanyListQuery = z.infer<typeof companyListQuerySchema>;

export const snippetListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  channel: z.enum(CRM_SNIPPET_CHANNELS).optional(),
  ...PAGE,
});
export type TSnippetListQuery = z.infer<typeof snippetListQuerySchema>;

export const analyticsQuerySchema = z.object({
  range: z.enum(CRM_ANALYTICS_RANGES).default("7"),
});

/** "a,b" in a query string as a deduplicated list; blank is none. */
const csvList = z
  .string()
  .max(2000)
  .optional()
  .transform((value) =>
    value
      ? [
          ...new Set(
            value
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean)
          ),
        ].slice(0, 20)
      : []
  );

export const broadcastPreviewQuerySchema = z.object({
  channelId: z.string().trim().min(1).max(64),
  filterStages: csvList.pipe(z.array(z.string().max(64))),
  filterTags: csvList.pipe(z.array(z.string().max(40))),
  onlyKnown: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});
export type TBroadcastPreviewQuery = z.infer<
  typeof broadcastPreviewQuerySchema
>;

export const broadcastRecipientsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(CRM_RECIPIENT_STATUSES).optional(),
});
export type TBroadcastRecipientsQuery = z.infer<
  typeof broadcastRecipientsQuerySchema
>;

export const broadcastListQuerySchema = z.object({
  platform: z.enum(CRM_PLATFORMS).optional(),
});

/** The first non-blank string among the `searchFilters` values. */
function searchTermOf(searchFilters: Record<string, unknown>) {
  const term = Object.values(searchFilters).find(
    (value): value is string => typeof value === "string" && value.trim() !== ""
  );
  return term?.trim().slice(0, 100);
}

function oneOf<T extends string>(
  values: readonly T[],
  value: unknown
): T | undefined {
  return typeof value === "string" &&
    (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

const KNOWLEDGE_ORDER_KEYS = ["createdAt", "updatedAt", "title"] as const;

export const knowledgeListQuerySchema = z
  .object({
    searchFilters: jsonRecord,
    filters: jsonRecord,
    orderKey: z.enum(KNOWLEDGE_ORDER_KEYS).optional(),
    orderRule: z.enum(["asc", "desc"]).optional(),
    ...PAGE,
  })
  .transform(({ searchFilters, filters, orderKey, orderRule, page, rows }) => ({
    search: searchTermOf(searchFilters),
    type: oneOf(CRM_KNOWLEDGE_TYPES, filters.type),
    vectorStatus: oneOf(CRM_VECTOR_STATUSES, filters.vectorStatus),
    orderKey: orderKey ?? "createdAt",
    orderRule: orderRule ?? "desc",
    page,
    rows,
  }));
export type TKnowledgeListQuery = z.infer<typeof knowledgeListQuerySchema>;

const AGENT_ORDER_KEYS = ["createdAt", "updatedAt", "name"] as const;

export const agentListQuerySchema = z
  .object({
    searchFilters: jsonRecord,
    filters: jsonRecord,
    orderKey: z.enum(AGENT_ORDER_KEYS).optional(),
    orderRule: z.enum(["asc", "desc"]).optional(),
    ...PAGE,
  })
  .transform(({ searchFilters, filters, orderKey, orderRule, page, rows }) => ({
    search: searchTermOf(searchFilters),
    agentType: oneOf(CRM_AGENT_TYPES, filters.agentType),
    isActive:
      filters.isActive === true || filters.isActive === "true"
        ? true
        : filters.isActive === false || filters.isActive === "false"
          ? false
          : undefined,
    orderKey: orderKey ?? "createdAt",
    orderRule: orderRule ?? "asc",
    page,
    rows,
  }));
export type TAgentListQuery = z.infer<typeof agentListQuerySchema>;
