import { OWNER, type TFeature, type TLevel } from "@palaloe/contracts";
import { inWords, t } from "@/i18n";

/** The parts of the app a role opens, as the navigation calls and draws them. */
export const FEATURE_META = inWords(
  (): Record<TFeature, { label: string; icon: string }> => ({
    inbox: { label: t("Inbox"), icon: "solar:inbox-linear" },
    calls: { label: t("Calls"), icon: "solar:phone-linear" },
    contacts: {
      label: t("Contacts"),
      icon: "solar:users-group-two-rounded-linear",
    },
    deals: { label: t("Deals"), icon: "solar:hand-money-linear" },
    tasks: { label: t("Tasks"), icon: "solar:check-circle-linear" },
    labels: { label: t("Stages, tags and fields"), icon: "solar:tag-linear" },
    snippets: { label: t("Snippets"), icon: "solar:bolt-linear" },
    campaigns: {
      label: t("Campaigns and templates"),
      icon: "solar:megaphone-linear",
    },
    automations: {
      label: t("Automations and comments"),
      icon: "solar:routing-2-linear",
    },
    dashboard: { label: t("Dashboard"), icon: "solar:chart-2-linear" },
    ai: { label: t("Agents, model and voice"), icon: "solar:sparkles-linear" },
    knowledge: { label: t("Documents and FAQs"), icon: "solar:book-2-linear" },
    connections: {
      label: t("Connections, API and webhooks"),
      icon: "solar:plug-circle-linear",
    },
    team: { label: t("Team"), icon: "solar:users-group-rounded-linear" },
    app: {
      label: t("Appearance, domain, security, updates"),
      icon: "solar:palette-round-linear",
    },
  }),
);

export const FEATURE_GROUPS = inWords(
  (): { name: string; features: TFeature[] }[] => [
    {
      name: t("Customers"),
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
    { name: t("Reach"), features: ["campaigns", "automations", "dashboard"] },
    { name: "AI", features: ["ai", "knowledge"] },
    { name: t("Settings"), features: ["connections", "team", "app"] },
  ],
);

export const LEVEL_LABEL = inWords((): Record<TLevel, string> => ({
  none: t("None"),
  view: t("View"),
  edit: t("Edit"),
}));

/** The owner's role has a name nobody can change; the others are the shop's own words. */
export const roleName = (id: string, name: string) =>
  id === OWNER ? t("Owner|who may do everything") : name;
