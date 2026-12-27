import type { TCrmMarketplacePlatform } from "@palaloe/contracts";
import { ulid } from "ulid";
import type {
  CrmMarketplaceShopStatus,
  Prisma,
} from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";

/** Where accounts sign in; the DB enum carries them among the Meta ones. */
export type TMarketplace = TCrmMarketplacePlatform;

/**
 * Connected marketplace shops. Token columns hold ciphertext ($pkg/secrets);
 * nothing here decrypts, and no select below is ever sent to Palaloe as is.
 */

export async function findByChannelId(channelId: string) {
  return prisma.crmMarketplaceShop.findUnique({
    where: { channelId },
    include: { channel: true },
  });
}

export async function findByShop(platform: TMarketplace, shopId: string) {
  return prisma.crmMarketplaceShop.findUnique({
    where: { platform_shopId: { platform, shopId } },
    include: { channel: true },
  });
}

export async function listByStatus(statuses: CrmMarketplaceShopStatus[]) {
  return prisma.crmMarketplaceShop.findMany({
    where: { status: { in: statuses } },
    include: { channel: true },
    orderBy: { createdAt: "asc" },
  });
}

/** Shops whose access token runs out before `before`. */
export async function listExpiringTokens(before: Date) {
  return prisma.crmMarketplaceShop.findMany({
    where: { status: "ACTIVE", accessTokenExpiresAt: { lt: before } },
    select: { channelId: true },
  });
}

/**
 * Creates the shop's channel and shop row, or renews both on a reconnect.
 * One transaction: a channel without its tokens would show as connected.
 */
export async function upsertConnected(data: {
  platform: TMarketplace;
  shopId: string;
  name: string;
  shop: Omit<
    Prisma.CrmMarketplaceShopUncheckedCreateInput,
    "id" | "channelId" | "platform" | "shopId"
  >;
}) {
  const externalChannelId = `${data.platform.toLowerCase()}:${data.shopId}`;
  return prisma.$transaction(async (tx) => {
    const channel = await tx.crmChannel.upsert({
      where: { externalChannelId },
      create: {
        id: ulid(),
        externalChannelId,
        type: data.platform,
        name: data.name,
      },
      update: { name: data.name },
    });
    const shop = await tx.crmMarketplaceShop.upsert({
      where: { channelId: channel.id },
      create: {
        id: ulid(),
        channelId: channel.id,
        platform: data.platform,
        shopId: data.shopId,
        ...data.shop,
      },
      update: { ...data.shop, lastError: null },
    });
    return { channel, shop };
  });
}

export async function update(
  id: string,
  data: Prisma.CrmMarketplaceShopUncheckedUpdateInput
) {
  return prisma.crmMarketplaceShop.update({ where: { id }, data });
}

export async function updateMany(
  where: Prisma.CrmMarketplaceShopWhereInput,
  data: Prisma.CrmMarketplaceShopUncheckedUpdateManyInput
) {
  return prisma.crmMarketplaceShop.updateMany({ where, data });
}
