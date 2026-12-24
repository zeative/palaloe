/**
 * The API surface, declared once.
 *
 * The API mounts routers with `apiPaths`; the web app builds request URLs with
 * `apiUrl`. Both come from the same constants, so a route cannot be renamed on
 * one side and silently 404 on the other.
 */

export const apiPaths = {
  auth: {
    base: "/auth",
    /** POST signs in, GET says who is signed in, DELETE signs out. */
    session: "/session",
    /** Your own name and email. */
    me: "/me",
    /** Changes your password and ends your other sessions. */
    password: "/password",
    forgotPassword: "/password/forgot",
    resetPassword: "/password/reset",
  },
  team: {
    base: "/team",
    root: "/",
    byId: "/:id",
  },
  crm: {
    base: "/crm",
    channels: "/channels",
    contacts: "/contacts",
    contactById: "/contacts/:id",
    contactCustomer: "/contacts/:id/customer",
    conversations: "/conversations",
    conversationById: "/conversations/:id",
    conversationMessages: "/conversations/:id/messages",
    conversationStatus: "/conversations/:id/status",
    conversationReset: "/conversations/:id/reset",
    /** Open threads per queue and channel, for the rail and the tabs. */
    conversationCounts: "/conversations/counts",
    /** Clears the thread's unread count. */
    conversationRead: "/conversations/:id/read",
    /** The AI writes a reply for the agent to edit; nothing is sent. */
    conversationDraft: "/conversations/:id/ai-draft",
    /** Files the right answer to a customer's question as an FAQ. */
    messageCorrection: "/conversations/:id/messages/:messageId/correction",
    messageReactions: "/conversations/:id/messages/:messageId/reactions",
    messageMedia: "/messages/:id/media",
    /** Asks for an upload URL; the file itself goes straight to storage. */
    uploads: "/uploads",
    snippets: "/snippets",
    snippetById: "/snippets/:id",
    analyticsOverview: "/analytics/overview",
    metaWebhook: "/webhooks/meta",
    /** Campaign templates; WhatsApp ones go through Meta's review. */
    templates: "/broadcast-templates",
    templateHeaderUpload: "/broadcast-templates/upload-header",
    templatesSyncAll: "/broadcast-templates/sync-all",
    templateById: "/broadcast-templates/:id",
    templateSubmit: "/broadcast-templates/:id/submit",
    templateSync: "/broadcast-templates/:id/sync",
    /** Campaigns: one template sent to many contacts. */
    broadcasts: "/broadcasts",
    broadcastPreview: "/broadcasts/preview",
    broadcastPreviewImport: "/broadcasts/preview-import",
    broadcastById: "/broadcasts/:id",
    broadcastRecipients: "/broadcasts/:id/recipients",
    broadcastStart: "/broadcasts/:id/start",
    broadcastPause: "/broadcasts/:id/pause",
    broadcastCancel: "/broadcasts/:id/cancel",
    /** Per-channel AI settings. */
    channelAgent: "/channels/:id/agent-config",
    channelAutomation: "/channels/:id/automation-toggles",
    channelReplyGuardLogs: "/channels/:id/reply-guard-logs",
    /** The AI that answers customers: personas, defaults, knowledge. */
    aiAgents: "/ai/agents",
    aiAgentById: "/ai/agents/:id",
    aiConfig: "/ai/config",
    aiConfigTools: "/ai/config/tools",
    knowledge: "/ai/knowledgebase",
    knowledgeReindexAll: "/ai/knowledgebase/reindex-all",
    knowledgeById: "/ai/knowledgebase/:id",
    knowledgeReindex: "/ai/knowledgebase/:id/reindex",
    /**
     * Marketplace buyer chat (Shopee, TikTok Shop). The webhooks are public
     * and check the marketplace's signature; the rest is admin-only.
     */
    marketplaceStatus: "/marketplace/status",
    marketplaceAuthorizeUrl: "/marketplace/authorize-url",
    marketplaceConnect: "/marketplace/connect",
    marketplaceShopSync: "/marketplace/shops/:channelId/sync",
    marketplaceShop: "/marketplace/shops/:channelId",
    shopeeWebhook: "/webhooks/shopee",
    tiktokShopWebhook: "/webhooks/tiktok-shop",
  },
  /** Served at the API root, outside any module. */
  site: {
    /**
     * The live inbox. A plain GET (admin bearer token) answers a single-use
     * ticket; a WebSocket upgrade with `?ticket=` opens the socket.
     */
    realtime: "/ws",
  },
} as const;

const join = (base: string, path: string) => `${base}${path}`;

/** Paths relative to the API origin: what an HTTP client calls. */
export const apiUrl = {
  auth: {
    session: join(apiPaths.auth.base, apiPaths.auth.session),
    me: join(apiPaths.auth.base, apiPaths.auth.me),
    password: join(apiPaths.auth.base, apiPaths.auth.password),
    forgotPassword: join(apiPaths.auth.base, apiPaths.auth.forgotPassword),
    resetPassword: join(apiPaths.auth.base, apiPaths.auth.resetPassword),
  },
  team: {
    list: apiPaths.team.base,
    byId: (id: string) => `${apiPaths.team.base}/${id}`,
  },
  crm: {
    channels: join(apiPaths.crm.base, apiPaths.crm.channels),
    contacts: join(apiPaths.crm.base, apiPaths.crm.contacts),
    contactById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.contacts}/${id}`,
    contactCustomer: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.contacts}/${id}/customer`,
    conversations: join(apiPaths.crm.base, apiPaths.crm.conversations),
    conversationById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${id}`,
    conversationMessages: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${id}/messages`,
    conversationStatus: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${id}/status`,
    conversationReset: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${id}/reset`,
    conversationCounts: join(
      apiPaths.crm.base,
      apiPaths.crm.conversationCounts
    ),
    conversationRead: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${id}/read`,
    conversationDraft: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${id}/ai-draft`,
    messageCorrection: (conversationId: string, messageId: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${conversationId}/messages/${messageId}/correction`,
    messageReactions: (conversationId: string, messageId: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${conversationId}/messages/${messageId}/reactions`,
    messageMedia: (id: string) => `${apiPaths.crm.base}/messages/${id}/media`,
    uploads: join(apiPaths.crm.base, apiPaths.crm.uploads),
    snippets: join(apiPaths.crm.base, apiPaths.crm.snippets),
    snippetById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.snippets}/${id}`,
    analyticsOverview: join(apiPaths.crm.base, apiPaths.crm.analyticsOverview),
    metaWebhook: join(apiPaths.crm.base, apiPaths.crm.metaWebhook),
    templates: join(apiPaths.crm.base, apiPaths.crm.templates),
    templateHeaderUpload: join(
      apiPaths.crm.base,
      apiPaths.crm.templateHeaderUpload
    ),
    templatesSyncAll: join(apiPaths.crm.base, apiPaths.crm.templatesSyncAll),
    templateById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.templates}/${id}`,
    templateSubmit: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.templates}/${id}/submit`,
    templateSync: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.templates}/${id}/sync`,
    broadcasts: join(apiPaths.crm.base, apiPaths.crm.broadcasts),
    broadcastPreview: join(apiPaths.crm.base, apiPaths.crm.broadcastPreview),
    broadcastPreviewImport: join(
      apiPaths.crm.base,
      apiPaths.crm.broadcastPreviewImport
    ),
    broadcastById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.broadcasts}/${id}`,
    broadcastRecipients: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.broadcasts}/${id}/recipients`,
    broadcastStart: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.broadcasts}/${id}/start`,
    broadcastPause: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.broadcasts}/${id}/pause`,
    broadcastCancel: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.broadcasts}/${id}/cancel`,
    channelAgent: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/agent-config`,
    channelAutomation: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/automation-toggles`,
    channelReplyGuardLogs: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/reply-guard-logs`,
    aiAgents: join(apiPaths.crm.base, apiPaths.crm.aiAgents),
    aiAgentById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.aiAgents}/${id}`,
    aiConfig: join(apiPaths.crm.base, apiPaths.crm.aiConfig),
    aiConfigTools: join(apiPaths.crm.base, apiPaths.crm.aiConfigTools),
    knowledge: join(apiPaths.crm.base, apiPaths.crm.knowledge),
    knowledgeReindexAll: join(
      apiPaths.crm.base,
      apiPaths.crm.knowledgeReindexAll
    ),
    knowledgeById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.knowledge}/${id}`,
    knowledgeReindex: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.knowledge}/${id}/reindex`,
    marketplaceStatus: join(apiPaths.crm.base, apiPaths.crm.marketplaceStatus),
    marketplaceAuthorizeUrl: join(
      apiPaths.crm.base,
      apiPaths.crm.marketplaceAuthorizeUrl
    ),
    marketplaceConnect: join(
      apiPaths.crm.base,
      apiPaths.crm.marketplaceConnect
    ),
    marketplaceShopSync: (channelId: string) =>
      `${apiPaths.crm.base}/marketplace/shops/${channelId}/sync`,
    marketplaceShop: (channelId: string) =>
      `${apiPaths.crm.base}/marketplace/shops/${channelId}`,
    shopeeWebhook: join(apiPaths.crm.base, apiPaths.crm.shopeeWebhook),
    tiktokShopWebhook: join(apiPaths.crm.base, apiPaths.crm.tiktokShopWebhook),
  },
  site: {
    realtime: apiPaths.site.realtime,
  },
} as const;
