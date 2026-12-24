import { formatWhatsappNumber } from "@palaloe/contracts";
import { ok, type Result } from "$lib/result";
import { env, isInstagramConfigured, isWhatsappConfigured } from "$pkg/config";
import { log } from "$pkg/logger";
import * as AiSettingsRepository from "./ai-settings.repository";
import { channelView } from "./ai-settings.service";
import * as ChannelRepository from "./channel.repository";

/**
 * Mirrors the configured Meta accounts into `CrmChannel`, once at boot.
 *
 * One WhatsApp number and one Instagram account per deploy, both from the
 * environment: there is no connect flow and no token in the database. A
 * channel removed from the environment keeps its row, so its history stays
 * readable; it just receives nothing new.
 */
export async function syncChannelsFromEnv(): Promise<void> {
  try {
    if (isWhatsappConfigured()) {
      const phone = env.WHATSAPP_DISPLAY_PHONE?.replace(/\D/g, "") || null;
      await ChannelRepository.upsertByExternalId({
        externalChannelId: env.WHATSAPP_PHONE_NUMBER_ID as string,
        type: "WHATSAPP",
        name: phone ? `WhatsApp ${formatWhatsappNumber(phone)}` : "WhatsApp",
        phone,
      });
    }
    if (isInstagramConfigured()) {
      const username = env.INSTAGRAM_USERNAME?.replace(/^@/, "") || null;
      await ChannelRepository.upsertByExternalId({
        externalChannelId: env.INSTAGRAM_ACCOUNT_ID as string,
        type: "INSTAGRAM",
        name: username ? `@${username}` : "Instagram",
        instagramUsername: username,
      });
    }
  } catch (error) {
    // The API serves everything else without channels; log and carry on.
    log.error("Channel sync failed", { error });
  }
}

export async function list(): Promise<Result<unknown>> {
  const channels = (await AiSettingsRepository.listChannels()).map(channelView);
  return ok({
    entries: channels,
    totalData: channels.length,
    totalPage: 1,
  });
}
