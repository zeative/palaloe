import type {
  TActivity,
  TActivityKind,
  TFeature,
  TLevel,
} from "@palaloe/contracts";
import { FEATURE_META, LEVEL_LABEL } from "@/constants/features";
import { said, t, tn } from "@/i18n";

type TSaid = {
  /** After the name: "Budi downloaded 1,204 contacts". */
  text: string;
  /** A little more, after it and paler. */
  more?: string | null;
};

/** "Password", and "Agent to Owner" with an arrow, which reads the same anywhere. */
function change(note: string | null): string | null {
  if (!note) return null;
  const whole = said(note);
  if (whole !== note) return whole;
  return note
    .split(", ")
    .map((part) => part.split(" to ").map(said).join(" → "))
    .join(", ");
}

/** "inbox: edit, Works in: Shop", by the names those have on a role's page. */
function opened(note: string | null): string | null {
  if (!note) return null;
  // Which channels comes last, and a name in it can have a comma.
  const [, levels = "", channels] = /^(.*?)(?:, )?(Works in: .*)?$/.exec(note)!;
  return [
    ...levels
      .split(", ")
      .filter(Boolean)
      .map((one) => {
        const [feature = "", level = ""] = one.split(": ");
        const name = FEATURE_META()[feature as TFeature]?.label ?? feature;
        return `${name}: ${LEVEL_LABEL()[level as TLevel] ?? level}`;
      }),
    ...(channels ? [said(channels)] : []),
  ].join(", ");
}

/** What each of them says. `about` and `note` are as the API wrote them down. */
const SAYS: Record<
  TActivityKind,
  (one: { about: string; note: string | null }) => TSaid
> = {
  signed_in: ({ note }) => ({ text: t("signed in"), more: change(note) }),
  sign_in_refused: ({ note }) => ({
    text: t("was not let in"),
    more: change(note),
  }),
  devices_signed_out: ({ note }) => ({
    text: tn(
      Number(note) || 0,
      "signed out {n} other device",
      "signed out {n} other devices",
    ),
  }),
  password_changed: () => ({ text: t("changed their password") }),
  password_reset: () => ({ text: t("reset their password") }),
  email_changed: ({ note }) => ({
    text: t("changed their email"),
    more: change(note),
  }),
  passkey_added: ({ about }) => ({ text: t("added a passkey"), more: about }),
  passkey_removed: ({ about }) => ({
    text: t("removed a passkey"),
    more: about,
  }),
  two_step_on: () => ({ text: t("turned on two-step") }),
  two_step_off: ({ about }) => ({
    text: about
      ? t("turned off two-step for {name}", { name: about })
      : t("turned off two-step"),
  }),
  recovery_codes_made: () => ({ text: t("made new recovery codes") }),

  member_added: ({ about, note }) => ({
    text: t("added {name}", { name: about }),
    more: change(note),
  }),
  member_changed: ({ about, note }) => ({
    text: t("changed {name}", { name: about }),
    more: change(note),
  }),
  member_removed: ({ about }) => ({
    text: t("removed {name}", { name: about }),
  }),
  role_added: ({ about }) => ({
    text: t("made the role {name}", { name: about }),
  }),
  role_changed: ({ about, note }) => ({
    text: t("changed the role {name}", { name: about }),
    more: opened(note),
  }),
  role_removed: ({ about }) => ({
    text: t("deleted the role {name}", { name: about }),
  }),

  contacts_exported: ({ note }) => ({
    text: tn(
      Number(note) || 0,
      "downloaded {n} contact",
      "downloaded {n} contacts",
    ),
  }),
  contacts_imported: ({ note }) => ({
    text: tn(
      Number(note) || 0,
      "imported {n} contact",
      "imported {n} contacts",
    ),
  }),
  contact_deleted: ({ about }) => ({
    text: t("deleted {name}", { name: about }),
  }),
  contacts_deleted: ({ note }) => ({
    text: tn(Number(note) || 0, "deleted {n} contact", "deleted {n} contacts"),
  }),
  company_deleted: ({ about }) => ({
    text: t("deleted the company {name}", { name: about }),
  }),
  deal_deleted: ({ about }) => ({
    text: t("deleted the deal {name}", { name: about }),
  }),
  chat_cleared: ({ about }) => ({
    text: t("cleared the chat with {name}", { name: about }),
  }),
  campaign_started: ({ about }) => ({
    text: t("started {name}", { name: about }),
  }),

  account_connected: ({ about, note }) => ({
    text: t("connected {name}", { name: said(about) }),
    more: change(note),
  }),
  account_disconnected: ({ about, note }) => ({
    text: t("disconnected {name}", { name: said(about) }),
    more: change(note),
  }),
  ai_connected: ({ about }) => ({
    text: t("connected {name}", { name: about }),
    more: "AI",
  }),
  ai_disconnected: ({ about }) => ({
    text: t("disconnected {name}", { name: about }),
    more: "AI",
  }),
  malware_check_on: () => ({ text: t("turned on malware detection") }),
  malware_check_off: () => ({ text: t("turned off malware detection") }),
  link_check_on: () => ({ text: t("turned on scam link warnings") }),
  link_check_off: () => ({ text: t("turned off scam link warnings") }),
  detector_on: ({ about }) => ({
    text: t("turned on {name}", { name: about }),
  }),
  detector_off: ({ about }) => ({
    text: t("turned off {name}", { name: about }),
  }),
  domain_set: ({ about }) => ({
    text: t("set the domain to {name}", { name: about }),
  }),
  domain_removed: ({ about }) => ({
    text: t("removed the domain {name}", { name: about }),
  }),
  api_key_added: ({ about }) => ({
    text: t("made the API key {name}", { name: about }),
  }),
  api_key_removed: ({ about }) => ({
    text: t("deleted the API key {name}", { name: about }),
  }),
  mcp_app_added: ({ about, note }) => ({
    text: t("let {name} in", { name: about }),
    more: note,
  }),
  mcp_app_removed: ({ about }) => ({
    text: t("shut {name} out", { name: about }),
  }),
  webhook_added: ({ about }) => ({
    text: t("added a webhook to {name}", { name: about }),
  }),
  webhook_changed: ({ about }) => ({
    text: t("changed the webhook to {name}", { name: about }),
  }),
  webhook_removed: ({ about }) => ({
    text: t("deleted the webhook to {name}", { name: about }),
  }),
  signing_key_changed: () => ({ text: t("made a new signing key") }),
  tool_added: ({ about }) => ({
    text: t("gave the AI the tool {name}", { name: about }),
  }),
  tool_changed: ({ about }) => ({
    text: t("changed the AI's tool {name}", { name: about }),
  }),
  tool_removed: ({ about }) => ({
    text: t("deleted the AI's tool {name}", { name: about }),
  }),
  mcp_added: ({ about }) => ({
    text: t("connected the MCP server {name}", { name: about }),
  }),
  mcp_changed: ({ about }) => ({
    text: t("changed the MCP server {name}", { name: about }),
  }),
  memories_cleared: () => ({
    text: t("made the AI forget what it remembers of people"),
  }),
  mcp_removed: ({ about }) => ({
    text: t("deleted the MCP server {name}", { name: about }),
  }),
  reply_check_set: ({ about }) => ({
    text: t("set the reply check"),
    more: about || null,
  }),
  reply_check_removed: () => ({ text: t("turned off the reply check") }),
  update_asked: ({ note }) => ({
    text: t("updated the app"),
    more: change(note),
  }),
};

export const saysOf = ({ kind, about, note }: TActivity): TSaid =>
  SAYS[kind]({ about: about ?? "", note });

/** Worth a second look when something is wrong. */
export const STANDS_OUT: ReadonlySet<TActivityKind> = new Set([
  "sign_in_refused",
  "contacts_exported",
  "two_step_off",
  "malware_check_off",
  "link_check_off",
  "api_key_added",
  "mcp_app_added",
  "webhook_added",
  "reply_check_removed",
]);
