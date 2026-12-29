import { prisma } from "$pkg/prisma";
import { receiveWhatsapp } from "./harness";

/** A customer who writes to the AI, and what a model says back. */

export const SARI = "6281234567890";

/** It wants to use a tool. */
export const uses = (name: string, args: unknown) => ({
  content: null,
  tool_calls: [
    {
      id: `t-${name}`,
      type: "function",
      function: { name, arguments: JSON.stringify(args) },
    },
  ],
});
export const says = (reply: string) => ({
  content: JSON.stringify({ verdict: "answer", reply, excerpts: [] }),
});
export const chatWithAi = async (text: string) => {
  await receiveWhatsapp({ from: SARI, text });
  await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
  const chat = await prisma.crmConversation.findFirstOrThrow();
  await prisma.crmConversation.update({
    where: { id: chat.id },
    data: { status: "AI_HANDLED" },
  });
  return chat;
};
export const answers = () =>
  prisma.crmMessage.findMany({
    where: { sender: "AI" },
    orderBy: { createdAt: "asc" },
  });
