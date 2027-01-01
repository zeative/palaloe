import { apiPaths, type TFeature } from "@palaloe/contracts";
import type { MiddlewareHandler } from "hono";
import { allows, callerOf, levelOf, refuseRole } from "$lib/access";
import { refuse } from "$lib/http";
import * as Sight from "./sight";

/**
 * What a role needs for each path of the CRM. Every path is in here, or it does
 * not compile: a new one says who it is for. One of several features is enough.
 */
type TNeed = {
  /** To read it. "anyone": whoever is signed in. */
  see: readonly TFeature[] | "anyone";
  /** To do anything else there. */
  change: readonly TFeature[];
  /** What is asked with a POST, and changes nothing. */
  isQuestion?: true;
  /** Reading it takes as much as changing it. */
  isGuarded?: true;
};

const of = (...features: TFeature[]): TNeed => ({
  see: features,
  change: features,
});
const anyoneSees = (...change: TFeature[]): TNeed => ({
  see: "anyone",
  change,
});
const question = (...features: TFeature[]): TNeed => ({
  ...of(...features),
  isQuestion: true,
});
const guarded = (...features: TFeature[]): TNeed => ({
  ...of(...features),
  isGuarded: true,
});

type TPaths = Omit<typeof apiPaths.crm, "base">;

const NEEDS: Record<keyof TPaths, TNeed | "public"> = {
  // Names, logos and which are on: every page draws them.
  channels: anyoneSees("connections"),
  channelTag: of("connections"),
  channelTakes: of("connections"),
  channelAgent: of("ai"),
  channelAutomation: of("ai"),
  channelReplyGuardLogs: of("ai"),
  channelGroups: of("ai"),
  discordTree: of("inbox"),
  // Opening a channel reads it, and is no more than that.
  discordRoom: question("inbox"),
  discordThreads: of("inbox"),
  discordPeople: of("inbox"),
  discordEmoji: of("inbox"),
  channelPosts: of("automations"),

  contacts: { see: ["contacts", "campaigns"], change: ["contacts"] },
  contactById: { see: ["contacts", "inbox"], change: ["contacts"] },
  // Everyone's number in one file.
  contactsExport: guarded("contacts"),
  contactsImport: of("contacts"),
  contactsBulk: of("contacts"),
  contactsOnPhone: guarded("connections"),
  contactChat: of("inbox"),
  contactPicture: anyoneSees("contacts"),
  memberPicture: anyoneSees("contacts"),
  contactCustomer: of("inbox", "contacts"),
  // What of it someone sees is up to the rest of their role (records.routes.ts).
  contactTimeline: of("contacts", "inbox"),
  contactNotes: of("contacts", "inbox"),
  // Said in their chats, so it is for who may read those.
  contactMemories: of("inbox"),
  contactMemory: of("inbox"),
  contactFill: { see: [], change: ["contacts", "deals", "tasks"] },
  companies: { see: ["contacts", "deals"], change: ["contacts"] },
  companyById: { see: ["contacts", "deals"], change: ["contacts"] },
  companyTimeline: of("contacts"),
  companyNotes: of("contacts"),
  // Whose it is decides the rest: only who wrote one may change it.
  noteById: of("contacts", "inbox", "deals"),
  deals: of("deals"),
  dealBoard: of("deals"),
  dealById: of("deals"),
  dealTimeline: of("deals"),
  dealNotes: of("deals"),
  tasks: of("tasks"),
  taskCounts: of("tasks"),
  taskById: of("tasks"),
  dealStages: anyoneSees("labels"),
  dealStageOrder: of("labels"),
  dealStageById: of("labels"),
  dealSettings: anyoneSees("labels"),
  fields: anyoneSees("labels"),
  fieldOrder: of("labels"),
  fieldById: of("labels"),

  conversations: of("inbox"),
  conversationById: of("inbox"),
  conversationMessages: of("inbox"),
  conversationStatus: of("inbox"),
  conversationReset: of("inbox"),
  conversationCounts: of("inbox"),
  conversationRead: of("inbox"),
  conversationDraft: of("inbox"),
  conversationMessage: of("inbox"),
  conversationTyping: of("inbox"),
  messageReactions: of("inbox"),
  messageCorrection: of("knowledge"),
  messageMedia: of("inbox"),
  messageTranscript: question("inbox"),
  messageScan: question("inbox"),
  // Whether to warn is for every inbox to know.
  checks: anyoneSees("app"),
  detectors: of("app"),
  detectorById: of("app"),
  links: question("inbox"),
  messageOriginal: of("inbox"),
  places: of("inbox"),

  conversationCall: of("calls"),
  conversationMayCall: of("calls"),
  calls: of("calls"),
  callsNow: of("calls"),
  callAnswer: of("calls"),
  callTake: of("calls"),
  callEnd: of("calls"),

  automations: of("automations"),
  automationById: of("automations"),
  labels: anyoneSees("labels"),
  stages: anyoneSees("labels"),
  stageOrder: of("labels"),
  stageById: of("labels"),
  tags: anyoneSees("labels"),
  tagByName: of("labels"),

  uploads: of("inbox", "campaigns", "automations", "contacts", "deals"),
  file: anyoneSees("inbox", "campaigns", "automations", "contacts", "deals"),
  snippets: { see: ["snippets", "inbox"], change: ["snippets"] },
  snippetById: { see: ["snippets", "inbox"], change: ["snippets"] },

  variables: {
    see: ["snippets", "inbox", "automations"],
    change: ["snippets"],
  },

  analyticsOverview: of("dashboard"),

  // Once the free window is over, a template is all an agent can send.
  templates: { see: ["campaigns", "inbox"], change: ["campaigns"] },
  templateById: { see: ["campaigns", "inbox"], change: ["campaigns"] },
  templateHeaderUpload: of("campaigns"),
  templatesSyncAll: of("campaigns"),
  templateSubmit: of("campaigns"),
  templateSync: of("campaigns"),
  broadcasts: of("campaigns"),
  broadcastPreview: of("campaigns"),
  broadcastPreviewImport: of("campaigns"),
  broadcastById: of("campaigns"),
  broadcastRecipients: of("campaigns"),
  broadcastStart: of("campaigns"),
  broadcastPause: of("campaigns"),
  broadcastCancel: of("campaigns"),

  aiAgents: of("ai"),
  aiAgentById: of("ai"),
  aiConfig: of("ai"),
  aiConfigTools: of("ai"),
  aiMemories: of("ai"),
  // They send what is known of a customer to an address: whoever connects things.
  ownTools: { see: ["ai"], change: ["connections"] },
  ownToolTry: { see: [], change: ["connections"] },
  ownToolById: { see: ["ai"], change: ["connections"] },
  mcpServers: { see: ["ai"], change: ["connections"] },
  mcpLook: { see: [], change: ["connections"] },
  mcpServerById: { see: ["ai"], change: ["connections"] },
  replyCheck: { see: ["ai"], change: ["connections"] },
  replyCheckTry: { see: [], change: ["connections"] },
  // Which are connected; how a key ends is for whoever may change it.
  aiProviders: anyoneSees("connections"),
  aiProviderById: of("connections"),
  aiProviderTest: of("ai"),
  aiEmbeddings: of("ai"),
  aiVoices: of("ai"),
  aiVoice: of("ai"),
  aiVoiceTry: of("ai"),
  aiCalls: of("ai"),
  aiCallModels: of("ai"),
  aiCallTry: of("ai"),

  knowledge: of("knowledge"),
  knowledgeById: of("knowledge"),
  knowledgeReindex: of("knowledge"),
  knowledgeReindexAll: of("knowledge"),
  knowledgeSearch: question("knowledge"),
  knowledgeRead: of("knowledge"),
  knowledgePage: of("knowledge"),

  marketplaceStatus: of("connections"),
  marketplaceAuthorizeUrl: of("connections"),
  marketplaceConnect: of("connections"),
  marketplaceShop: of("connections"),
  marketplaceShopSync: of("connections", "inbox"),

  // The platforms, and links with a signature in them.
  hello: "public",
  fileLink: "public",
  metaWebhook: "public",
  whatsappWebWebhook: "public",
  shopeeWebhook: "public",
  tiktokShopWebhook: "public",
  tiktokWebhook: "public",
};

const isOpen = (part: string) => part.startsWith(":");

/** Those that name every part of their path go before those that do not. */
const RULES = Object.entries(NEEDS)
  .flatMap(([name, need]) =>
    need === "public"
      ? []
      : [
          {
            parts: apiPaths.crm[name as keyof TPaths].split("/"),
            thing: Sight.thingAt(apiPaths.crm[name as keyof TPaths]),
            need,
          },
        ]
  )
  .toSorted(
    (a, b) => a.parts.filter(isOpen).length - b.parts.filter(isOpen).length
  );

function ruleFor(path: string) {
  const parts = path.split("/");
  const rule = RULES.find(
    (one) =>
      one.parts.length === parts.length &&
      one.parts.every((part, i) => isOpen(part) || part === parts[i])
  );
  if (!rule) return null;
  const named = parts[rule.parts.findIndex(isOpen)];
  return { ...rule, id: named && decodeURIComponent(named) };
}
export const needFor = (path: string): TNeed | null =>
  ruleFor(path)?.need ?? null;

/**
 * After `signedIn`: lets through whose role has what the path needs, to what is in an
 * account they work in. The rest is not there.
 */
export const guard: MiddlewareHandler = async (c, next) => {
  const rule = ruleFor(c.req.path.slice(apiPaths.crm.base.length));
  // Not one of ours: the router says so.
  if (!rule) return next();
  const { need, thing, id } = rule;
  const asked = levelOf(c.req.method);
  const isRead = asked === "view";
  const features = isRead ? need.see : need.change;
  const level = need.isGuarded ? "edit" : need.isQuestion ? "view" : asked;
  if (features !== "anyone" && !allows(callerOf(c).access, features, level)) {
    return refuseRole(c);
  }
  if (thing && id && !(await Sight.reaches(thing, id))) {
    return refuse(c, 404, "This is not here, or not yours to see");
  }
  await next();
};
