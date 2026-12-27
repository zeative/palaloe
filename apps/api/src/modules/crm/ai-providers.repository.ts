import { EMBEDDINGS_AUTO, type TAiModel, VOICE_AUTO } from "@palaloe/contracts";
import { prisma } from "$pkg/prisma";

export type TProviderRow = {
  id: string;
  encryptedKey: string | null;
  keyHint: string | null;
  baseUrl: string | null;
  models: unknown;
  embeddings: unknown;
};

export async function list(): Promise<TProviderRow[]> {
  return prisma.crmAiProvider.findMany({ orderBy: { createdAt: "asc" } });
}

export async function save(
  id: string,
  data: {
    encryptedKey: string | null;
    keyHint: string | null;
    baseUrl: string | null;
    models: TAiModel[];
    embeddings: TAiModel[];
  }
) {
  return prisma.crmAiProvider.upsert({
    where: { id },
    create: { id, ...data },
    update: data,
  });
}

/** What its key can use now, without touching the key. */
export async function saveModels(
  id: string,
  data: { models: TAiModel[]; embeddings: TAiModel[] }
) {
  return prisma.crmAiProvider.updateMany({ where: { id }, data });
}

/** Takes the provider out, and every choice of one of its models with it. */
export async function remove(id: string) {
  const ofIts = { startsWith: `${id}:` };
  await prisma.$transaction([
    prisma.crmAiProvider.deleteMany({ where: { id } }),
    prisma.crmAiAgent.updateMany({
      where: { modelOverride: ofIts },
      data: { modelOverride: null },
    }),
    prisma.crmAiConfig.updateMany({
      where: { defaultModel: ofIts },
      data: { defaultModel: "" },
    }),
    prisma.crmAiConfig.updateMany({
      where: { embeddingModel: ofIts },
      data: { embeddingModel: EMBEDDINGS_AUTO },
    }),
    prisma.crmAiConfig.updateMany({
      where: { voice: ofIts },
      data: { voice: VOICE_AUTO, voiceName: null },
    }),
  ]);
}
