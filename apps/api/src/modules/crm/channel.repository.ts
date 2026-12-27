import { ulid } from "ulid";
import type { CrmPlatform, Prisma } from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";

export async function findById(id: string) {
  return prisma.crmChannel.findUnique({ where: { id } });
}

export async function findByExternalId(externalChannelId: string) {
  return prisma.crmChannel.findUnique({ where: { externalChannelId } });
}

export async function upsertByExternalId(data: {
  externalChannelId: string;
  type: CrmPlatform;
  name: string;
  phone?: string | null;
  instagramUsername?: string | null;
}) {
  return prisma.crmChannel.upsert({
    where: { externalChannelId: data.externalChannelId },
    create: { id: ulid(), ...data },
    update: {
      name: data.name,
      phone: data.phone ?? null,
      instagramUsername: data.instagramUsername ?? null,
    },
  });
}

export async function touch(id: string, at: Date) {
  return prisma.crmChannel.update({
    where: { id },
    data: { lastUpdated: at },
  });
}

export async function update(
  id: string,
  data: Prisma.CrmChannelUncheckedUpdateInput
) {
  return prisma.crmChannel.update({ where: { id }, data });
}
