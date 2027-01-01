import { ulid } from "ulid";
import type {
  CrmTemplateStatus,
  Prisma,
} from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";
import * as Sight from "./sight";

const TEMPLATE_INCLUDE = {
  channel: {
    select: { id: true, name: true, type: true, externalChannelId: true },
  },
  _count: { select: { broadcasts: true } },
} satisfies Prisma.CrmTemplateInclude;

/** Every template they may see, newest first: the web app filters them itself. */
export async function listAll() {
  return prisma.crmTemplate.findMany({
    where: Sight.ofAccounts(),
    include: TEMPLATE_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
}

export async function findById(id: string) {
  return prisma.crmTemplate.findUnique({
    where: { id },
    include: TEMPLATE_INCLUDE,
  });
}

export async function create(
  data: Omit<Prisma.CrmTemplateUncheckedCreateInput, "id">
) {
  return prisma.crmTemplate.create({
    data: { id: ulid(), ...data },
    include: TEMPLATE_INCLUDE,
  });
}

export async function update(
  id: string,
  data: Prisma.CrmTemplateUncheckedUpdateInput
) {
  return prisma.crmTemplate.update({
    where: { id },
    data,
    include: TEMPLATE_INCLUDE,
  });
}

export async function remove(id: string) {
  return prisma.crmTemplate.delete({ where: { id } });
}

/** WhatsApp templates Meta has seen whose status can still change. */
export async function listSyncable() {
  return prisma.crmTemplate.findMany({
    where: {
      metaTemplateId: { not: null },
      status: { in: ["PENDING", "APPROVED", "PAUSED"] },
      channel: { type: "WHATSAPP" },
    },
    select: { id: true },
  });
}

/** Campaigns still able to send with this template. */
export async function countLiveBroadcasts(templateId: string) {
  return prisma.crmBroadcast.count({
    where: { templateId, status: { in: ["QUEUED", "RUNNING", "PAUSED"] } },
  });
}

export type TTemplateStatus = CrmTemplateStatus;
