import { z } from "zod";

/**
 * Who did what, for the owner to look back at. Only what matters when something is
 * wrong: who came in, who may do what, what left, and what was connected. Never the
 * text of a chat.
 */

export const ACTIVITY_GROUPS = ["access", "team", "customers", "app"] as const;
export type TActivityGroup = (typeof ACTIVITY_GROUPS)[number];

/** Everything that is written down, by what it is about. */
export const ACTIVITIES = {
  signed_in: "access",
  sign_in_refused: "access",
  devices_signed_out: "access",
  password_changed: "access",
  password_reset: "access",
  email_changed: "access",
  passkey_added: "access",
  passkey_removed: "access",
  two_step_on: "access",
  two_step_off: "access",
  recovery_codes_made: "access",

  member_added: "team",
  member_changed: "team",
  member_removed: "team",
  role_added: "team",
  role_changed: "team",
  role_removed: "team",

  contacts_exported: "customers",
  contacts_imported: "customers",
  contact_deleted: "customers",
  contacts_deleted: "customers",
  company_deleted: "customers",
  deal_deleted: "customers",
  chat_cleared: "customers",
  campaign_started: "customers",

  account_connected: "app",
  account_disconnected: "app",
  ai_connected: "app",
  ai_disconnected: "app",
  malware_check_on: "app",
  malware_check_off: "app",
  link_check_on: "app",
  link_check_off: "app",
  detector_on: "app",
  detector_off: "app",
  api_key_added: "app",
  api_key_removed: "app",
  mcp_app_added: "app",
  mcp_app_removed: "app",
  webhook_added: "app",
  webhook_changed: "app",
  webhook_removed: "app",
  signing_key_changed: "app",
  tool_added: "app",
  tool_changed: "app",
  tool_removed: "app",
  mcp_added: "app",
  mcp_changed: "app",
  mcp_removed: "app",
  memories_cleared: "app",
  reply_check_set: "app",
  reply_check_removed: "app",
  domain_set: "app",
  domain_removed: "app",
  update_asked: "app",
} as const satisfies Record<string, TActivityGroup>;
export type TActivityKind = keyof typeof ACTIVITIES;

export type TActivity = {
  id: string;
  at: string;
  kind: TActivityKind;
  /** Null when it was nobody on the team: the server itself. */
  who: { id: string | null; name: string } | null;
  /** The one it was done to: a person, a role, an account. */
  about: string | null;
  /** In a few words: "Agent to Admin", "1,204". */
  note: string | null;
  device: string | null;
  address: string | null;
};
/** Newest first. `next` asks for the ones before; null: that was all. */
export type TActivityPage = { entries: TActivity[]; next: string | null };

export const activityQuerySchema = z.object({
  group: z.enum(ACTIVITY_GROUPS).optional(),
  /** Someone's id. */
  who: z.string().max(40).optional(),
  before: z.string().max(40).optional(),
});
export type TActivityQuery = z.input<typeof activityQuerySchema>;
