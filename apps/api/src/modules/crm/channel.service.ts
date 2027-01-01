import {
  canHaveGroups,
  type crmChannelTagSchema,
  type crmChannelTakesSchema,
  formatWhatsappNumber,
  threadsChannelId,
  viaPhoneId,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { accountsOf } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as AiSettingsRepository from "./ai-settings.repository";
import { channelView } from "./ai-settings.service";
import * as Calls from "./calls.service";
import * as ChannelRepository from "./channel.repository";
import * as Discord from "./discord.service";
import * as Email from "./email.service";
import * as Sight from "./sight";
import * as Threads from "./threads.service";

/**
 * Mirrors the connected numbers, accounts, Pages, profiles, bots and mailboxes into
 * `CrmChannel`, at boot and whenever the owner changes one.
 *
 * A channel whose keys were taken out keeps its row, so its history stays
 * readable and comes back with it; it just receives nothing new.
 */
export async function syncChannels(): Promise<void> {
  try {
    for (const { account, keys } of accountsOf("whatsapp")) {
      await ChannelRepository.upsertByExternalId({
        externalChannelId: account,
        type: "WHATSAPP",
        ...whatsappName(keys.displayName, keys.displayPhone),
      });
    }
    for (const { account, keys } of accountsOf("whatsapp-web")) {
      await ChannelRepository.upsertByExternalId({
        externalChannelId: viaPhoneId(account),
        type: "WHATSAPP",
        ...whatsappName(keys.displayName, keys.phone),
      });
    }
    for (const { account, keys } of accountsOf("instagram")) {
      const username = keys.username?.replace(/^@/, "") || null;
      await ChannelRepository.upsertByExternalId({
        externalChannelId: account,
        type: "INSTAGRAM",
        name: username ? `@${username}` : "Instagram",
        instagramUsername: username,
      });
    }
    for (const { account, keys } of accountsOf("facebook")) {
      await ChannelRepository.upsertByExternalId({
        externalChannelId: account,
        type: "FACEBOOK",
        name: keys.pageName ?? "Facebook",
      });
    }
    for (const { account, keys } of accountsOf("threads")) {
      await ChannelRepository.upsertByExternalId({
        externalChannelId: threadsChannelId(account),
        type: "THREADS",
        name: `@${keys.username}`,
      });
    }
    for (const { account, keys } of accountsOf("discord")) {
      await ChannelRepository.upsertByExternalId({
        externalChannelId: account,
        type: "DISCORD",
        name: keys.username,
      });
    }
    for (const { account, keys } of accountsOf("mailbox")) {
      await ChannelRepository.upsertByExternalId({
        externalChannelId: account,
        type: "EMAIL",
        name: keys.name || account,
      });
    }
    Email.watchAll();
    Discord.watchAll();
    Threads.watchAll();
    await Calls.listen();
  } catch (error) {
    // The API serves everything else without channels; log and carry on.
    log.error("Channel sync failed", { error });
  }
}

function whatsappName(name?: string, number?: string) {
  const phone = number?.replace(/\D/g, "") || null;
  return {
    name:
      name ?? (phone ? `WhatsApp ${formatWhatsappNumber(phone)}` : "WhatsApp"),
    phone,
  };
}

export async function list(): Promise<Result<unknown>> {
  const channels = (await AiSettingsRepository.listChannels())
    .filter(({ id }) => Sight.seesAccount(id))
    .map(channelView);
  return ok({
    entries: channels,
    totalData: channels.length,
    totalPage: 1,
  });
}

/** What an account is told from the others by, wherever chats are listed. */
export async function setTag(
  id: string,
  tag: z.output<typeof crmChannelTagSchema>
): Promise<Result<null>> {
  if (!(await ChannelRepository.findById(id))) {
    return fail("Channel not found", 404);
  }
  await ChannelRepository.update(id, tag);
  return ok(null);
}

/** What comes in besides messages people wrote to this account. */
export async function setTakes(
  id: string,
  { groups, automatic, calls }: z.output<typeof crmChannelTakesSchema>
): Promise<Result<null>> {
  const channel = await ChannelRepository.findById(id);
  if (!channel) return fail("Channel not found", 404);
  if (groups !== undefined && !canHaveGroups(channel)) {
    return fail("This account has no groups", 422);
  }
  if (automatic !== undefined && channel.type !== "EMAIL") {
    return fail("Only a mailbox gets newsletters", 422);
  }
  const trouble = calls && (await Calls.canSwitch(channel, calls));
  if (trouble) return fail(trouble, 422);
  await ChannelRepository.update(id, { groups, automatic, calls });
  if (calls) {
    // The engine starts again to do so, and nobody has to wait for it.
    void Calls.listen().catch((error) =>
      log.error("Calls could not be switched", { error })
    );
  }
  return ok(null);
}
