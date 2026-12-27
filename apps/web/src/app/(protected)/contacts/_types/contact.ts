import type { TContactCategory } from "@/constants/contact-categories";

/** Contact row for Contacts table */
export type ContactRow = {
  id: string;
  name: string;
  /**
   * Channel category, verbatim from the API (`WHATSAPP` / `INSTAGRAM` / `WEB`).
   *
   * Must NOT be narrowed to the two platforms the add/edit dialogs can assign:
   * the backend column is the `PLATFORM_TYPE` enum, no HTTP-layer validation
   * constrains it, and `BroadcastService` already propagates a channel's type
   * here. Render it through `contactCategoryLabel`, never by direct comparison.
   */
  category: TContactCategory;
  /** Of the team's own stages (services/labels). */
  stageId?: string | null;
  /** WhatsApp number in international format without + (e.g. 6281234567890) */
  noWhatsapp?: string | null;
  /** Instagram username without @ */
  instagramUsername?: string | null;
  tiktokUsername?: string | null;
  /** The buyer's name on Shopee or TikTok Shop. */
  marketplaceUsername?: string | null;
  avatarUrl?: string | null;
  email: string | null;
  /** Multiple tags like "sosial media, website" */
  tags: string[];
  lastUpdated: string;
  /** Row write stamp; `lastUpdated` only moves on channel activity */
  updatedAt?: string;
  createdAt?: string;
  /** Origin of the contact (DM, COMMENT, STORY, AD, IMPORT) */
  source?: string | null;
  /** Within the 24h messaging window (reachable by DM) */
  inWindow?: boolean;
  /** Absolute expiry of the messaging window, ISO string or null */
  windowExpiresAt?: string | null;
};
