import type { TFeature, TLevel } from "@palaloe/contracts";

/** The parts of the app a role opens, as the navigation calls and draws them. */
export const FEATURE_META: Record<TFeature, { label: string; icon: string }> = {
  inbox: { label: "Inbox", icon: "solar:inbox-linear" },
  calls: { label: "Calls", icon: "solar:phone-linear" },
  contacts: {
    label: "Contacts",
    icon: "solar:users-group-two-rounded-linear",
  },
  deals: { label: "Deals", icon: "solar:hand-money-linear" },
  tasks: { label: "Tasks", icon: "solar:check-circle-linear" },
  labels: { label: "Stages, tags and fields", icon: "solar:tag-linear" },
  snippets: { label: "Snippets", icon: "solar:bolt-linear" },
  campaigns: {
    label: "Campaigns and templates",
    icon: "solar:megaphone-linear",
  },
  automations: {
    label: "Automations and comments",
    icon: "solar:routing-2-linear",
  },
  dashboard: { label: "Dashboard", icon: "solar:chart-2-linear" },
  ai: { label: "Agents, model and voice", icon: "solar:sparkles-linear" },
  knowledge: { label: "Documents and FAQs", icon: "solar:book-2-linear" },
  connections: {
    label: "Connections, API and webhooks",
    icon: "solar:plug-circle-linear",
  },
  team: { label: "Team", icon: "solar:users-group-rounded-linear" },
  app: {
    label: "Appearance, domain, security, updates",
    icon: "solar:palette-round-linear",
  },
};

export const FEATURE_GROUPS: { name: string; features: TFeature[] }[] = [
  {
    name: "Customers",
    features: [
      "inbox",
      "calls",
      "contacts",
      "deals",
      "tasks",
      "labels",
      "snippets",
    ],
  },
  { name: "Reach", features: ["campaigns", "automations", "dashboard"] },
  { name: "AI", features: ["ai", "knowledge"] },
  { name: "Settings", features: ["connections", "team", "app"] },
];

export const LEVEL_LABEL: Record<TLevel, string> = {
  none: "None",
  view: "View",
  edit: "Edit",
};
