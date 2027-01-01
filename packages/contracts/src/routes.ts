/**
 * The API surface, declared once.
 *
 * The API mounts routers with `apiPaths`; the web app builds request URLs with
 * `apiUrl`. Both come from the same constants, so a route cannot be renamed on
 * one side and silently 404 on the other.
 */

import type { TBrandPicture } from "./appearance";

export const apiPaths = {
  auth: {
    base: "/auth",
    /** POST signs in, GET says who is signed in, DELETE signs out. */
    session: "/session",
    /** The second step: a code. */
    sessionCode: "/session/code",
    /** Signs in with a passkey, and no password. */
    sessionPasskey: "/session/passkey",
    /** Public. POST has something for a passkey to sign. */
    passkeyAsk: "/passkeys/ask",
    /** The ways you sign in, and where you are signed in. */
    ways: "/ways",
    /** POST says it is still you, before what matters is changed. */
    proof: "/proof",
    passkeys: "/passkeys",
    passkeyNew: "/passkeys/new",
    passkeyById: "/passkeys/:id",
    /** POST starts it, PUT turns it on with a first code, DELETE turns it off. */
    twoStep: "/two-step",
    recoveryCodes: "/two-step/codes",
    /** DELETE signs out everywhere else. */
    devices: "/devices",
    deviceById: "/devices/:id",
    /** Your own name and email. */
    me: "/me",
    /** Changes your password and ends your other sessions. */
    password: "/password",
    forgotPassword: "/password/forgot",
    resetPassword: "/password/reset",
    /** Public. GET: does this install have an owner yet? POST creates one. */
    setup: "/setup",
  },
  /** The name this install answers to, set by the owner. */
  domain: {
    base: "/domain",
    root: "/",
    /** Asked by our own proxy only: whether a name is ours… */
    ask: "/ask",
    /** …and where a request without HTTPS should go instead. */
    plain: "/plain",
    /** From the owner's browser: the address it is at. */
    found: "/found",
  },
  /** Which version this is, and which is out. */
  updates: {
    base: "/updates",
    /** GET, and PUT to change whether it looks and does it by itself. */
    root: "/",
    /** POST looks right now. */
    check: "/check",
    /** POST puts the newest in place, where the updater runs. */
    install: "/install",
    /** The updater's own: GET what to do, POST how it goes. */
    updater: "/updater",
  },
  /** The way from an empty install to a working inbox. */
  onboarding: {
    base: "/onboarding",
    root: "/",
    /** POST fills an empty inbox with a made-up shop, DELETE takes it out. */
    sample: "/sample",
  },
  team: {
    base: "/team",
    root: "/",
    /** Before the people: "roles" is nobody's id. */
    roles: "/roles",
    roleById: "/roles/:id",
    byId: "/:id",
    /** DELETE turns off someone's second step: their phone is gone. */
    twoStep: "/:id/two-step",
  },
  /** Who did what. */
  activity: {
    base: "/activity",
    root: "/",
  },
  /** GET is public: the sign-in page wears the install's colours too. */
  appearance: {
    base: "/appearance",
    root: "/",
    picture: "/pictures/:picture",
  },
  /** Keys for the outside services, the owner's to paste and take away. */
  connections: {
    base: "/connections",
    root: "/",
    /** PUT takes a service's name, DELETE the id of one account. */
    byId: "/:id",
    /** Linking a WhatsApp number by its QR code. */
    links: "/whatsapp-web/links",
    linkById: "/whatsapp-web/links/:id",
    /** Whether mail from a mailbox is trusted: `?address=`. */
    mailTrust: "/mailbox/trust",
  },
  /** For a company's own systems: keys to the open API, and who is told what. */
  developers: {
    base: "/developers",
    keys: "/keys",
    keyById: "/keys/:id",
    webhooks: "/webhooks",
    webhookById: "/webhooks/:id",
    /** POST sends it something, to see that it arrives. */
    webhookTest: "/webhooks/:id/test",
    deliveries: "/webhooks/:id/deliveries",
    /** POST tries one again now. */
    deliveryById: "/deliveries/:id",
    /** What proves a request is from here. POST makes another one. */
    signing: "/signing",
  },
  /** AI apps that work in here (mcp.ts). The root is what they talk to. */
  mcp: {
    base: "/mcp",
    /** Who an app's sign-in goes to, and what it can do (RFC 9728 and 8414). */
    resourceInfo: "/info/resource",
    serverInfo: "/info/server",
    register: "/register",
    token: "/token",
    revoke: "/revoke",
    /** Who asks to be let in, and the answer of whoever is signed in. */
    ask: "/ask",
    answer: "/answer",
    apps: "/apps",
    appById: "/apps/:id",
  },
  crm: {
    base: "/crm",
    channels: "/channels",
    contacts: "/contacts",
    contactById: "/contacts/:id",
    /** Everyone the list's filters match, as a CSV file. */
    contactsExport: "/contacts/export",
    contactsImport: "/contacts/import",
    /** One change to many: to those named, or to everyone the list's filters match. */
    contactsBulk: "/contacts/bulk",
    /** The address book of a phone linked by its QR code. */
    contactsOnPhone: "/contacts/on-phone",
    /** The chat with a contact, opened now where that is allowed. */
    contactChat: "/contacts/:id/chat",
    contactPicture: "/contacts/:id/picture",
    memberPicture: "/group-members/:id/picture",
    contactCustomer: "/contacts/:id/customer",
    /** Everything that happened with them, the newest first. */
    contactTimeline: "/contacts/:id/timeline",
    contactNotes: "/contacts/:id/notes",
    /** The AI reads the chat for what nobody wrote down yet; it changes nothing. */
    contactFill: "/contacts/:id/fill",
    /** What the AI remembers of them. */
    contactMemories: "/contacts/:id/memories",
    contactMemory: "/contacts/:id/memories/:memoryId",
    companies: "/companies",
    companyById: "/companies/:id",
    companyTimeline: "/companies/:id/timeline",
    companyNotes: "/companies/:id/notes",
    /** Only who wrote one may change it. */
    noteById: "/notes/:id",
    deals: "/deals",
    /** What is open, stage by stage. */
    dealBoard: "/deals/board",
    dealById: "/deals/:id",
    dealTimeline: "/deals/:id/timeline",
    dealNotes: "/deals/:id/notes",
    dealStages: "/deal-stages",
    /** PUT every ID in the new order. */
    dealStageOrder: "/deal-stages/order",
    dealStageById: "/deal-stages/:id",
    /** What every amount is in. */
    dealSettings: "/deal-settings",
    tasks: "/tasks",
    /** How many of yours are late or due today. */
    taskCounts: "/tasks/counts",
    taskById: "/tasks/:id",
    /** What the team wants to know of its contacts, companies and deals. */
    fields: "/fields",
    fieldOrder: "/fields/order",
    fieldById: "/fields/:id",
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
    /** One we sent: PATCH its text, or DELETE it, on the customer's phone too. */
    conversationMessage: "/conversations/:id/messages/:messageId",
    /** "typing…" on the customer's side, for a few seconds. */
    conversationTyping: "/conversations/:id/typing",
    /** The place a Google Maps link is of. */
    places: "/places",
    messageMedia: "/messages/:id/media",
    /** What is said in a voice message. */
    messageTranscript: "/messages/:id/transcript",
    messageScan: "/messages/:id/scan",
    /** Whether customers' files and links are looked at. */
    checks: "/checks",
    /** Who else is asked about links and files, and what they say of a link. */
    detectors: "/detectors",
    detectorById: "/detectors/:id",
    links: "/links",
    /** What happens by itself. */
    automations: "/automations",
    automationById: "/automations/:id",
    /** The stages and tags contacts are sorted by. */
    labels: "/labels",
    stages: "/stages",
    /** PUT every ID in the new order. */
    stageOrder: "/stages/order",
    stageById: "/stages/:id",
    tags: "/tags",
    tagByName: "/tags/:name",
    /** The account's latest posts, to pick one from. */
    channelPosts: "/channels/:id/posts",
    /** Whether a chat can be called, and calling it. */
    conversationCall: "/conversations/:id/call",
    /** Asks the customer whether we may (WhatsApp through Meta). */
    conversationMayCall: "/conversations/:id/may-call",
    /** The ones before, newest first; the ones going on. */
    calls: "/calls",
    callsNow: "/calls/now",
    callAnswer: "/calls/:id/answer",
    /** From the AI, or from a colleague. */
    callTake: "/calls/:id/take",
    callEnd: "/calls/:id/end",
    /** An email the way it was laid out, as HTML. */
    messageOriginal: "/messages/:id/original",
    /** Asks for an upload URL; the file itself goes straight to storage. */
    uploads: "/uploads",
    /** A file kept on this server: PUT once, then read. */
    file: "/files/:folder/:name",
    /** Says that this install is what answers at an address. Public. */
    hello: "/webhooks/hello",
    /** The same for a platform that fetches it itself, by a signed link. */
    fileLink: "/webhooks/files/:folder/:name",
    snippets: "/snippets",
    snippetById: "/snippets/:id",
    /** The shop's own words for a message. PUT takes all of them. */
    variables: "/variables",
    analyticsOverview: "/analytics/overview",
    metaWebhook: "/webhooks/meta",
    /** Where the engine behind QR-linked numbers reports, on this machine. */
    whatsappWebWebhook: "/webhooks/whatsapp-web",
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
    channelTag: "/channels/:id/tag",
    channelTakes: "/channels/:id/takes",
    channelAutomation: "/channels/:id/automation-toggles",
    channelReplyGuardLogs: "/channels/:id/reply-guard-logs",
    /** Its groups, and in which of them the AI answers. */
    channelGroups: "/channels/:id/groups",
    /** A Discord bot's servers, and what is in them. */
    discordTree: "/channels/:id/discord",
    /** POST fetches what was said there, and says which chat it is. */
    discordRoom: "/channels/:id/discord/:room",
    /** The posts of a forum, and POST for a new one, or a thread on a message. */
    discordThreads: "/channels/:id/discord/:room/threads",
    /** Who can be tagged there. */
    discordPeople: "/channels/:id/discord/:room/people",
    /** One of a server's own emojis. */
    discordEmoji: "/discord-emojis/:id",
    /** The AI that answers customers: personas, defaults, knowledge. */
    aiAgents: "/ai/agents",
    aiAgentById: "/ai/agents/:id",
    aiConfig: "/ai/config",
    aiConfigTools: "/ai/config/tools",
    /** DELETE forgets what the AI remembers of everyone. */
    aiMemories: "/ai/memories",
    /** What the AI can ask of the company's own service. */
    ownTools: "/ai/tools",
    /** POST asks it once, before it is saved. */
    ownToolTry: "/ai/tools/try",
    ownToolById: "/ai/tools/:id",
    /** MCP servers whose tools the AI may use. */
    mcpServers: "/ai/mcp",
    /** POST tells what is at an address, before it is saved. */
    mcpLook: "/ai/mcp/look",
    mcpServerById: "/ai/mcp/:id",
    /** Who looks at an answer before it goes out. */
    replyCheck: "/ai/reply-check",
    replyCheckTry: "/ai/reply-check/try",
    /** Whose models the AI runs on, each with a key of the owner's. */
    aiProviders: "/ai/providers",
    aiProviderTest: "/ai/providers/test",
    aiEmbeddings: "/ai/providers/embeddings",
    /** The voices to choose from, choosing one, and hearing it. */
    aiVoices: "/ai/providers/voices",
    aiVoice: "/ai/providers/voice",
    aiVoiceTry: "/ai/providers/voice/try",
    /** How the AI is on the phone, what there is to choose, and timing it. */
    aiCalls: "/ai/providers/calls",
    aiCallModels: "/ai/providers/calls/models",
    aiCallTry: "/ai/providers/calls/try",
    aiProviderById: "/ai/providers/:id",
    knowledge: "/ai/knowledgebase",
    knowledgeReindexAll: "/ai/knowledgebase/reindex-all",
    knowledgeSearch: "/ai/knowledgebase/search",
    knowledgeRead: "/ai/knowledgebase/read",
    /** POST tells what is on a page of the web, before it is added. */
    knowledgePage: "/ai/knowledgebase/page",
    knowledgeById: "/ai/knowledgebase/:id",
    knowledgeReindex: "/ai/knowledgebase/:id/reindex",
    /**
     * Marketplace buyer chat (Shopee, TikTok Shop). The webhooks are public
     * and check the marketplace's signature; connecting a shop is the owner's.
     */
    marketplaceStatus: "/marketplace/status",
    marketplaceAuthorizeUrl: "/marketplace/authorize-url",
    marketplaceConnect: "/marketplace/connect",
    marketplaceShopSync: "/marketplace/shops/:channelId/sync",
    marketplaceShop: "/marketplace/shops/:channelId",
    shopeeWebhook: "/webhooks/shopee",
    tiktokShopWebhook: "/webhooks/tiktok-shop",
    tiktokWebhook: "/webhooks/tiktok",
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
    sessionCode: join(apiPaths.auth.base, apiPaths.auth.sessionCode),
    sessionPasskey: join(apiPaths.auth.base, apiPaths.auth.sessionPasskey),
    passkeyAsk: join(apiPaths.auth.base, apiPaths.auth.passkeyAsk),
    ways: join(apiPaths.auth.base, apiPaths.auth.ways),
    proof: join(apiPaths.auth.base, apiPaths.auth.proof),
    passkeys: join(apiPaths.auth.base, apiPaths.auth.passkeys),
    passkeyNew: join(apiPaths.auth.base, apiPaths.auth.passkeyNew),
    passkeyById: (id: string) =>
      `${apiPaths.auth.base}${apiPaths.auth.passkeys}/${id}`,
    twoStep: join(apiPaths.auth.base, apiPaths.auth.twoStep),
    recoveryCodes: join(apiPaths.auth.base, apiPaths.auth.recoveryCodes),
    devices: join(apiPaths.auth.base, apiPaths.auth.devices),
    deviceById: (id: string) =>
      `${apiPaths.auth.base}${apiPaths.auth.devices}/${id}`,
    me: join(apiPaths.auth.base, apiPaths.auth.me),
    password: join(apiPaths.auth.base, apiPaths.auth.password),
    forgotPassword: join(apiPaths.auth.base, apiPaths.auth.forgotPassword),
    resetPassword: join(apiPaths.auth.base, apiPaths.auth.resetPassword),
    setup: join(apiPaths.auth.base, apiPaths.auth.setup),
  },
  domain: {
    root: apiPaths.domain.base,
    found: join(apiPaths.domain.base, apiPaths.domain.found),
  },
  updates: {
    root: apiPaths.updates.base,
    check: join(apiPaths.updates.base, apiPaths.updates.check),
    install: join(apiPaths.updates.base, apiPaths.updates.install),
    updater: join(apiPaths.updates.base, apiPaths.updates.updater),
  },
  onboarding: {
    status: apiPaths.onboarding.base,
    sample: join(apiPaths.onboarding.base, apiPaths.onboarding.sample),
  },
  team: {
    list: apiPaths.team.base,
    roles: join(apiPaths.team.base, apiPaths.team.roles),
    roleById: (id: string) =>
      `${apiPaths.team.base}${apiPaths.team.roles}/${id}`,
    byId: (id: string) => `${apiPaths.team.base}/${id}`,
    twoStep: (id: string) => `${apiPaths.team.base}/${id}/two-step`,
  },
  activity: {
    root: apiPaths.activity.base,
  },
  appearance: {
    root: apiPaths.appearance.base,
    picture: (picture: TBrandPicture) =>
      `${apiPaths.appearance.base}/pictures/${picture}`,
  },
  connections: {
    root: apiPaths.connections.base,
    byId: (id: string) =>
      `${apiPaths.connections.base}/${encodeURIComponent(id)}`,
    links: join(apiPaths.connections.base, apiPaths.connections.links),
    linkById: (id: string) =>
      `${apiPaths.connections.base}${apiPaths.connections.links}/${id}`,
    mailTrust: (address: string) =>
      `${apiPaths.connections.base}${apiPaths.connections.mailTrust}?address=${encodeURIComponent(address)}`,
  },
  developers: {
    keys: join(apiPaths.developers.base, apiPaths.developers.keys),
    keyById: (id: string) => `${apiPaths.developers.base}/keys/${id}`,
    webhooks: join(apiPaths.developers.base, apiPaths.developers.webhooks),
    webhookById: (id: string) => `${apiPaths.developers.base}/webhooks/${id}`,
    webhookTest: (id: string) =>
      `${apiPaths.developers.base}/webhooks/${id}/test`,
    deliveries: (id: string) =>
      `${apiPaths.developers.base}/webhooks/${id}/deliveries`,
    deliveryById: (id: string) =>
      `${apiPaths.developers.base}/deliveries/${id}`,
    signing: join(apiPaths.developers.base, apiPaths.developers.signing),
  },
  mcp: {
    root: apiPaths.mcp.base,
    resourceInfo: join(apiPaths.mcp.base, apiPaths.mcp.resourceInfo),
    serverInfo: join(apiPaths.mcp.base, apiPaths.mcp.serverInfo),
    register: join(apiPaths.mcp.base, apiPaths.mcp.register),
    token: join(apiPaths.mcp.base, apiPaths.mcp.token),
    revoke: join(apiPaths.mcp.base, apiPaths.mcp.revoke),
    ask: join(apiPaths.mcp.base, apiPaths.mcp.ask),
    answer: join(apiPaths.mcp.base, apiPaths.mcp.answer),
    apps: join(apiPaths.mcp.base, apiPaths.mcp.apps),
    appById: (id: string) => `${apiPaths.mcp.base}/apps/${id}`,
  },
  crm: {
    channels: join(apiPaths.crm.base, apiPaths.crm.channels),
    contacts: join(apiPaths.crm.base, apiPaths.crm.contacts),
    contactById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.contacts}/${id}`,
    contactsExport: `${apiPaths.crm.base}${apiPaths.crm.contactsExport}`,
    contactsBulk: join(apiPaths.crm.base, apiPaths.crm.contactsBulk),
    contactsImport: join(apiPaths.crm.base, apiPaths.crm.contactsImport),
    contactsOnPhone: join(apiPaths.crm.base, apiPaths.crm.contactsOnPhone),
    contactChat: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.contacts}/${id}/chat`,
    contactPicture: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.contacts}/${id}/picture`,
    memberPicture: (id: string) =>
      `${apiPaths.crm.base}/group-members/${encodeURIComponent(id)}/picture`,
    contactCustomer: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.contacts}/${id}/customer`,
    contactTimeline: (id: string) =>
      `${apiPaths.crm.base}/contacts/${id}/timeline`,
    contactNotes: (id: string) => `${apiPaths.crm.base}/contacts/${id}/notes`,
    contactFill: (id: string) => `${apiPaths.crm.base}/contacts/${id}/fill`,
    contactMemories: (id: string) =>
      `${apiPaths.crm.base}/contacts/${id}/memories`,
    contactMemory: (id: string, memoryId: string) =>
      `${apiPaths.crm.base}/contacts/${id}/memories/${memoryId}`,
    companies: join(apiPaths.crm.base, apiPaths.crm.companies),
    companyById: (id: string) => `${apiPaths.crm.base}/companies/${id}`,
    companyTimeline: (id: string) =>
      `${apiPaths.crm.base}/companies/${id}/timeline`,
    companyNotes: (id: string) => `${apiPaths.crm.base}/companies/${id}/notes`,
    noteById: (id: string) => `${apiPaths.crm.base}/notes/${id}`,
    deals: join(apiPaths.crm.base, apiPaths.crm.deals),
    dealBoard: join(apiPaths.crm.base, apiPaths.crm.dealBoard),
    dealById: (id: string) => `${apiPaths.crm.base}/deals/${id}`,
    dealTimeline: (id: string) => `${apiPaths.crm.base}/deals/${id}/timeline`,
    dealNotes: (id: string) => `${apiPaths.crm.base}/deals/${id}/notes`,
    dealStages: join(apiPaths.crm.base, apiPaths.crm.dealStages),
    dealStageOrder: join(apiPaths.crm.base, apiPaths.crm.dealStageOrder),
    dealStageById: (id: string) => `${apiPaths.crm.base}/deal-stages/${id}`,
    dealSettings: join(apiPaths.crm.base, apiPaths.crm.dealSettings),
    tasks: join(apiPaths.crm.base, apiPaths.crm.tasks),
    taskCounts: join(apiPaths.crm.base, apiPaths.crm.taskCounts),
    taskById: (id: string) => `${apiPaths.crm.base}/tasks/${id}`,
    fields: join(apiPaths.crm.base, apiPaths.crm.fields),
    fieldOrder: join(apiPaths.crm.base, apiPaths.crm.fieldOrder),
    fieldById: (id: string) => `${apiPaths.crm.base}/fields/${id}`,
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
    conversationMessage: (conversationId: string, messageId: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${conversationId}/messages/${messageId}`,
    conversationTyping: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${id}/typing`,
    places: join(apiPaths.crm.base, apiPaths.crm.places),
    messageReactions: (conversationId: string, messageId: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${conversationId}/messages/${messageId}/reactions`,
    messageMedia: (id: string) => `${apiPaths.crm.base}/messages/${id}/media`,
    messageTranscript: (id: string) =>
      `${apiPaths.crm.base}/messages/${id}/transcript`,
    messageScan: (id: string) => `${apiPaths.crm.base}/messages/${id}/scan`,
    checks: join(apiPaths.crm.base, apiPaths.crm.checks),
    detectors: join(apiPaths.crm.base, apiPaths.crm.detectors),
    detectorById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.detectors}/${id}`,
    links: join(apiPaths.crm.base, apiPaths.crm.links),
    automations: join(apiPaths.crm.base, apiPaths.crm.automations),
    automationById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.automations}/${id}`,
    labels: join(apiPaths.crm.base, apiPaths.crm.labels),
    stages: join(apiPaths.crm.base, apiPaths.crm.stages),
    stageOrder: join(apiPaths.crm.base, apiPaths.crm.stageOrder),
    stageById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.stages}/${id}`,
    tags: join(apiPaths.crm.base, apiPaths.crm.tags),
    tagByName: (name: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.tags}/${encodeURIComponent(name)}`,
    channelPosts: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/posts`,
    conversationCall: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${id}/call`,
    conversationMayCall: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.conversations}/${id}/may-call`,
    calls: join(apiPaths.crm.base, apiPaths.crm.calls),
    callsNow: join(apiPaths.crm.base, apiPaths.crm.callsNow),
    callAnswer: (id: string) => `${apiPaths.crm.base}/calls/${id}/answer`,
    callTake: (id: string) => `${apiPaths.crm.base}/calls/${id}/take`,
    callEnd: (id: string) => `${apiPaths.crm.base}/calls/${id}/end`,
    messageOriginal: (id: string) =>
      `${apiPaths.crm.base}/messages/${id}/original`,
    uploads: join(apiPaths.crm.base, apiPaths.crm.uploads),
    hello: join(apiPaths.crm.base, apiPaths.crm.hello),
    /** `key` is "attachments/01J….jpg". */
    file: (key: string) => `${apiPaths.crm.base}/files/${key}`,
    fileLink: (key: string) => `${apiPaths.crm.base}/webhooks/files/${key}`,
    snippets: join(apiPaths.crm.base, apiPaths.crm.snippets),
    variables: join(apiPaths.crm.base, apiPaths.crm.variables),
    snippetById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.snippets}/${id}`,
    analyticsOverview: join(apiPaths.crm.base, apiPaths.crm.analyticsOverview),
    metaWebhook: join(apiPaths.crm.base, apiPaths.crm.metaWebhook),
    whatsappWebWebhook: join(
      apiPaths.crm.base,
      apiPaths.crm.whatsappWebWebhook
    ),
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
    channelTakes: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/takes`,
    channelTag: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/tag`,
    channelAgent: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/agent-config`,
    channelAutomation: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/automation-toggles`,
    channelReplyGuardLogs: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/reply-guard-logs`,
    channelGroups: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/groups`,
    discordTree: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/discord`,
    discordRoom: (id: string, room: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/discord/${room}`,
    discordThreads: (id: string, room: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/discord/${room}/threads`,
    discordPeople: (id: string, room: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.channels}/${id}/discord/${room}/people`,
    discordEmoji: (id: string) => `${apiPaths.crm.base}/discord-emojis/${id}`,
    aiAgents: join(apiPaths.crm.base, apiPaths.crm.aiAgents),
    aiAgentById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.aiAgents}/${id}`,
    aiConfig: join(apiPaths.crm.base, apiPaths.crm.aiConfig),
    aiConfigTools: join(apiPaths.crm.base, apiPaths.crm.aiConfigTools),
    aiMemories: join(apiPaths.crm.base, apiPaths.crm.aiMemories),
    ownTools: join(apiPaths.crm.base, apiPaths.crm.ownTools),
    ownToolTry: join(apiPaths.crm.base, apiPaths.crm.ownToolTry),
    ownToolById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.ownTools}/${id}`,
    mcpServers: join(apiPaths.crm.base, apiPaths.crm.mcpServers),
    mcpLook: join(apiPaths.crm.base, apiPaths.crm.mcpLook),
    mcpServerById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.mcpServers}/${id}`,
    replyCheck: join(apiPaths.crm.base, apiPaths.crm.replyCheck),
    replyCheckTry: join(apiPaths.crm.base, apiPaths.crm.replyCheckTry),
    aiProviders: join(apiPaths.crm.base, apiPaths.crm.aiProviders),
    aiProviderTest: join(apiPaths.crm.base, apiPaths.crm.aiProviderTest),
    aiEmbeddings: join(apiPaths.crm.base, apiPaths.crm.aiEmbeddings),
    aiVoices: join(apiPaths.crm.base, apiPaths.crm.aiVoices),
    aiCalls: join(apiPaths.crm.base, apiPaths.crm.aiCalls),
    aiCallModels: join(apiPaths.crm.base, apiPaths.crm.aiCallModels),
    aiCallTry: join(apiPaths.crm.base, apiPaths.crm.aiCallTry),
    aiVoice: join(apiPaths.crm.base, apiPaths.crm.aiVoice),
    aiVoiceTry: join(apiPaths.crm.base, apiPaths.crm.aiVoiceTry),
    aiProviderById: (id: string) =>
      `${apiPaths.crm.base}${apiPaths.crm.aiProviders}/${id}`,
    knowledge: join(apiPaths.crm.base, apiPaths.crm.knowledge),
    knowledgeReindexAll: join(
      apiPaths.crm.base,
      apiPaths.crm.knowledgeReindexAll
    ),
    knowledgeSearch: join(apiPaths.crm.base, apiPaths.crm.knowledgeSearch),
    knowledgeRead: join(apiPaths.crm.base, apiPaths.crm.knowledgeRead),
    knowledgePage: join(apiPaths.crm.base, apiPaths.crm.knowledgePage),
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
    tiktokWebhook: join(apiPaths.crm.base, apiPaths.crm.tiktokWebhook),
  },
  site: {
    realtime: apiPaths.site.realtime,
  },
} as const;
