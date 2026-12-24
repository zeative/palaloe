import { getError } from "@/utils/api";
import type { PreviewTemplate } from "../_lib/ig-preview";

export type TriggerType = "WELCOME" | "KEYWORD" | "DEFAULT" | "COMMENT";
export type ActionType =
  "SEND_TEXT" | "SEND_SNIPPET" | "ADD_TAG" | "HIDE_COMMENT" | "DELETE_COMMENT";

export type RuleAction = {
  type: ActionType;
  text?: string;
  templateId?: string;
  tag?: string;
};

export type AutomationRule = {
  id: string;
  trigger: TriggerType;
  keyword?: string | null;
  postId?: string | null;
  enabled: boolean;
  actions?: RuleAction[];
  conditions?: { publicReplyText?: string } | null;
  createdAt?: string;
  updatedAt?: string;
};

export type IgChannel = {
  id: string;
  name: string;
  type: string;
  instagramUsername?: string | null;
  // Absent on older payloads — treat undefined as "unknown", never as off.
  commentAutomationEnabled?: boolean;
};

export type RuleTemplate = {
  id: string;
  name: string;
  displayName?: string;
} & PreviewTemplate;

export type RulesResponse =
  { content?: AutomationRule[] } | AutomationRule[] | undefined;

export const rulesParams = (channelId: string) => ({
  platform: "INSTAGRAM",
  channelId,
});
// Read and optimistic writes must share this exact key, or the flip silently misses the cache.
export const rulesKey = (channelId: string) =>
  ["automation-rules", rulesParams(channelId)] as const;

export function rulesOf(data: RulesResponse): AutomationRule[] {
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.content) ? data.content : [];
}

export function patchRules(
  data: RulesResponse,
  id: string,
  patch: Partial<AutomationRule>,
): RulesResponse {
  const apply = (list: AutomationRule[]) =>
    list.map((r) => (r.id === id ? { ...r, ...patch } : r));
  if (Array.isArray(data)) return apply(data);
  if (data && Array.isArray(data.content))
    return { ...data, content: apply(data.content) };
  return data;
}

export const errorMessage = (e: unknown) => getError(e).message;

export const TRIGGERS: {
  value: TriggerType;
  label: string;
  option: string;
  icon: string;
  hint: string;
}[] = [
  {
    value: "KEYWORD",
    label: "Keyword",
    option: "Message contains a keyword",
    icon: "lucide:text-search",
    hint: "A DM that contains a word you choose.",
  },
  {
    value: "COMMENT",
    label: "Comment",
    option: "Comment on a post",
    icon: "lucide:message-square-text",
    hint: "Someone comments on one post or any post.",
  },
  {
    value: "WELCOME",
    label: "First message",
    option: "First message from a user",
    icon: "lucide:hand",
    hint: "The first DM a person ever sends you.",
  },
  {
    value: "DEFAULT",
    label: "Fallback",
    option: "Any message (fallback)",
    icon: "lucide:messages-square",
    hint: "Any DM that no other rule matched.",
  },
];

export const triggerMeta = (t: TriggerType) =>
  TRIGGERS.find((x) => x.value === t) ?? TRIGGERS[0];

// Describes a rule in the same words the form uses, for labels, toasts and confirmations.
export function describeRule(
  rule: Pick<AutomationRule, "trigger" | "keyword">,
) {
  const label = triggerMeta(rule.trigger).label;
  return rule.keyword ? `${label} "${rule.keyword}"` : label;
}

// Accept a pasted post/reel URL and keep just the shortcode; the backend matches it against the media id too.
export function extractPostId(raw: string): string {
  const m = raw.trim().match(/instagram\.com\/(?:p|reel|reels|tv)\/([^/?#]+)/i);
  return m ? m[1] : raw.trim();
}

export function formatWib(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export const nf = new Intl.NumberFormat("en-US");

// Pulls the new rule's id out of whichever envelope the API used.
export function createdIdOf(res: unknown): string | undefined {
  const r = res as
    | { content?: { id?: string }; data?: { id?: string }; id?: string }
    | undefined;
  return r?.content?.id ?? r?.data?.id ?? r?.id;
}
