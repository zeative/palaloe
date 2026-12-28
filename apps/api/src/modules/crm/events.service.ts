import type { TDoer, THappened, TStageThen } from "@palaloe/contracts";
import { nextId } from "$lib/id";
import { log, requestContext } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import * as Realtime from "./realtime";

/**
 * Writes down what happens with someone and their deals, for the page about them
 * (timeline.service.ts), and has every open page that shows them look again.
 */

type TAbout = {
  contactId?: string | null;
  companyId?: string | null;
  dealId?: string | null;
};

/** Whoever asked for it; the server itself is an automation. */
export function doerNow(): TDoer {
  const { who, via } = requestContext.getStore() ?? {};
  if (via) return { by: "api", name: via.name };
  return who ? { by: "team", userId: who.id } : { by: "automation" };
}
/** Which row it is of its kind: a person, or an API key. */
const idOf = (doer: TDoer) =>
  doer.by === "team"
    ? doer.userId
    : doer.by === "api"
      ? (requestContext.getStore()?.via?.id ?? null)
      : null;
export const AI: TDoer = { by: "ai" };
export const AUTOMATION: TDoer = { by: "automation" };

/** What was done is done: this failing does not undo it. */
export async function happened(
  { contactId, dealId }: TAbout,
  what: THappened,
  doer: TDoer = doerNow()
): Promise<void> {
  try {
    await prisma.crmEvent.create({
      data: {
        id: nextId(),
        by: doer.by,
        userId: idOf(doer),
        contactId,
        dealId,
        what,
      },
    });
  } catch (error) {
    log.error("What happened was not written down", {
      event: what.event,
      error,
    });
  }
}

/** Something about them is new: ids only, and whoever may see it asks for it. */
export function changed(about: TAbout) {
  Realtime.tell("records_changed", {
    contactId: about.contactId ?? null,
    companyId: about.companyId ?? null,
    dealId: about.dealId ?? null,
  });
}

/** A contact's stage by the name it has now. */
export async function stageThen(id: string | null): Promise<TStageThen | null> {
  const stage = id ? await prisma.crmStage.findUnique({ where: { id } }) : null;
  return stage && { name: stage.name, colour: stage.colour as TColourThen };
}
type TColourThen = TStageThen["colour"];

/** What sorting someone changed, one line for each. */
export async function sorted(
  contactId: string,
  before: { stageId: string | null; tags: string[] },
  after: { stageId: string | null; tags: string[] },
  doer: TDoer = doerNow()
): Promise<void> {
  if (before.stageId !== after.stageId) {
    const [from, to] = await Promise.all([
      stageThen(before.stageId),
      stageThen(after.stageId),
    ]);
    await happened({ contactId }, { event: "stage", from, to }, doer);
  }
  const added = after.tags.filter((tag) => !before.tags.includes(tag));
  const removed = before.tags.filter((tag) => !after.tags.includes(tag));
  if (added.length + removed.length > 0) {
    await happened({ contactId }, { event: "tags", added, removed }, doer);
  }
}
