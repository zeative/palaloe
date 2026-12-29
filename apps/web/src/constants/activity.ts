import type { TActivity, TActivityKind } from "@palaloe/contracts";
import { plural } from "@/utils/format";

type TSaid = {
  /** After the name: "Budi downloaded 1,204 contacts". */
  text: string;
  /** A little more, after it and paler. */
  more?: string | null;
};

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const some = (note: string | null, one: string, many?: string) =>
  plural(Number(note) || 0, one, many);

/** What each of them says. `about` and `note` are as the API wrote them down. */
const SAYS: Record<
  TActivityKind,
  (one: { about: string; note: string | null }) => TSaid
> = {
  signed_in: ({ note }) => ({ text: "signed in", more: note }),
  sign_in_refused: ({ note }) => ({ text: "was not let in", more: note }),
  devices_signed_out: ({ note }) => ({
    text: `signed out ${some(note, "other device")}`,
  }),
  password_changed: () => ({ text: "changed their password" }),
  password_reset: () => ({ text: "reset their password" }),
  email_changed: ({ note }) => ({ text: "changed their email", more: note }),
  passkey_added: ({ about }) => ({ text: "added a passkey", more: about }),
  passkey_removed: ({ about }) => ({ text: "removed a passkey", more: about }),
  two_step_on: () => ({ text: "turned on two-step" }),
  two_step_off: ({ about }) => ({
    text: about ? `turned off two-step for ${about}` : "turned off two-step",
  }),
  recovery_codes_made: () => ({ text: "made new recovery codes" }),

  member_added: ({ about, note }) => ({ text: `added ${about}`, more: note }),
  member_changed: ({ about, note }) => ({
    text: `changed ${about}`,
    more: note,
  }),
  member_removed: ({ about }) => ({ text: `removed ${about}` }),
  role_added: ({ about }) => ({ text: `made the role ${about}` }),
  role_changed: ({ about, note }) => ({
    text: `changed the role ${about}`,
    more: note && upper(note),
  }),
  role_removed: ({ about }) => ({ text: `deleted the role ${about}` }),

  contacts_exported: ({ note }) => ({
    text: `downloaded ${some(note, "contact")}`,
  }),
  contacts_imported: ({ note }) => ({
    text: `imported ${some(note, "contact")}`,
  }),
  contact_deleted: ({ about }) => ({ text: `deleted ${about}` }),
  company_deleted: ({ about }) => ({ text: `deleted the company ${about}` }),
  deal_deleted: ({ about }) => ({ text: `deleted the deal ${about}` }),
  chat_cleared: ({ about }) => ({ text: `cleared the chat with ${about}` }),
  campaign_started: ({ about }) => ({ text: `started ${about}` }),

  account_connected: ({ about, note }) => ({
    text: `connected ${about}`,
    more: note,
  }),
  account_disconnected: ({ about, note }) => ({
    text: `disconnected ${about}`,
    more: note,
  }),
  ai_connected: ({ about }) => ({ text: `connected ${about}`, more: "AI" }),
  ai_disconnected: ({ about }) => ({
    text: `disconnected ${about}`,
    more: "AI",
  }),
  malware_check_on: () => ({ text: "turned on malware detection" }),
  malware_check_off: () => ({ text: "turned off malware detection" }),
  link_check_on: () => ({ text: "turned on scam link warnings" }),
  link_check_off: () => ({ text: "turned off scam link warnings" }),
  detector_on: ({ about }) => ({ text: `turned on ${about}` }),
  detector_off: ({ about }) => ({ text: `turned off ${about}` }),
  domain_set: ({ about }) => ({ text: `set the domain to ${about}` }),
  domain_removed: ({ about }) => ({ text: `removed the domain ${about}` }),
  api_key_added: ({ about }) => ({ text: `made the API key ${about}` }),
  api_key_removed: ({ about }) => ({ text: `deleted the API key ${about}` }),
  mcp_app_added: ({ about, note }) => ({ text: `let ${about} in`, more: note }),
  mcp_app_removed: ({ about }) => ({ text: `shut ${about} out` }),
  webhook_added: ({ about }) => ({ text: `added a webhook to ${about}` }),
  webhook_changed: ({ about }) => ({ text: `changed the webhook to ${about}` }),
  webhook_removed: ({ about }) => ({ text: `deleted the webhook to ${about}` }),
  signing_key_changed: () => ({ text: "made a new signing key" }),
  tool_added: ({ about }) => ({ text: `gave the AI the tool ${about}` }),
  tool_changed: ({ about }) => ({ text: `changed the AI's tool ${about}` }),
  tool_removed: ({ about }) => ({ text: `deleted the AI's tool ${about}` }),
  mcp_added: ({ about }) => ({ text: `connected the MCP server ${about}` }),
  mcp_changed: ({ about }) => ({ text: `changed the MCP server ${about}` }),
  memories_cleared: () => ({
    text: "made the AI forget what it remembers of people",
  }),
  mcp_removed: ({ about }) => ({ text: `deleted the MCP server ${about}` }),
  reply_check_set: ({ about }) => ({
    text: "set the reply check",
    more: about || null,
  }),
  reply_check_removed: () => ({ text: "turned off the reply check" }),
  update_asked: ({ note }) => ({ text: "updated the app", more: note }),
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
