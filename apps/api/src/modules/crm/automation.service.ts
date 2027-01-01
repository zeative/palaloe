import type {
  automationSchema,
  TAutomation,
  TAutomationAction,
  TAutomationCondition,
  TContactRef,
  TPost,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { accountOf } from "$pkg/connections";
import { prisma } from "$pkg/prisma";
import * as AutomationRepository from "./automation.repository";
import * as Comments from "./comments.service";
import { PERSON } from "./deals.service";

/** What happens by itself, as the team sets it up. */

const NOT_FOUND = () => fail("This is gone already", 404);

/** Whoever one of them tells, by their faces. */
async function peopleOf(
  rows: AutomationRepository.TStored[]
): Promise<Map<string, TContactRef>> {
  const ids = rows.flatMap(({ actions }) => toldBy(actions));
  const people = await prisma.crmContact.findMany({
    where: { id: { in: ids.map(({ contactId }) => contactId) } },
    select: PERSON,
  });
  return new Map(people.map((one) => [one.id, one]));
}
const toldBy = (actions: TAutomationAction[]) =>
  actions.flatMap((one) => (one.type === "notify" ? one.to : []));

const view = (
  row: AutomationRepository.TStored,
  people: Map<string, TContactRef>
): TAutomation => ({
  id: row.id,
  trigger: row.trigger,
  conditions: row.conditions,
  actions: row.actions,
  posts: row.posts,
  people: toldBy(row.actions).flatMap(
    ({ contactId }) => people.get(contactId) ?? []
  ),
  isActive: row.isActive,
  runs: row.runs,
  problem: row.problem,
});

export async function list(): Promise<Result<TAutomation[]>> {
  const rows = await AutomationRepository.list();
  const people = await peopleOf(rows);
  return ok(rows.map((row) => view(row, people)));
}

export async function save(
  data: z.output<typeof automationSchema>,
  id?: string
): Promise<Result<TAutomation>> {
  const before = id ? await AutomationRepository.findById(id) : null;
  if (id && !before) return NOT_FOUND();
  const gone = await missing(data);
  if (gone) return fail(gone, 422);

  let posts: TPost[] = [];
  if (data.trigger === "comment") {
    const prepared = await prepare(data, before?.posts ?? []);
    if (!prepared.ok) return prepared;
    posts = prepared.data;
  }
  const row = await AutomationRepository.save({ ...data, posts }, id);
  return ok(view(row, await peopleOf([row])));
}

/** What it names and someone threw away meanwhile. */
async function missing({
  conditions,
  actions,
}: z.output<typeof automationSchema>): Promise<string | null> {
  const stages = [
    ...conditions.flatMap((one) => (one.field === "stage" ? one.values : [])),
    ...actions.flatMap((one) => (one.type === "stage" ? one.stageId : [])),
  ];
  const known = await prisma.crmStage.count({ where: { id: { in: stages } } });
  if (known < new Set(stages).size) return "Pick another stage: one is gone";
  const dealStages = [
    ...conditions.flatMap((one) =>
      one.field === "deal-stage" ? one.values : []
    ),
    ...actions.flatMap((one) => (one.type === "deal" ? one.stageId : [])),
  ];
  const there = await prisma.crmDealStage.count({
    where: { id: { in: dealStages } },
  });
  if (there < new Set(dealStages).size) {
    return "Pick another deal stage: one is gone";
  }
  const people = actions.flatMap((one) =>
    one.type === "assign" || one.type === "task" ? (one.userId ?? []) : []
  );
  const here = await prisma.user.count({ where: { id: { in: people } } });
  if (here < new Set(people).size) {
    return "Pick someone else: they left the team";
  }
  const told = toldBy(actions);
  const contacts = new Set(told.map(({ contactId }) => contactId));
  const channels = new Set(told.map(({ channelId }) => channelId));
  const [reached, from] = await Promise.all([
    prisma.crmContact.count({ where: { id: { in: [...contacts] } } }),
    prisma.crmChannel.count({ where: { id: { in: [...channels] } } }),
  ]);
  return reached < contacts.size || from < channels.size
    ? "Pick someone else to tell: they are gone"
    : null;
}

/** The accounts whose comments it is about: named, by their posts, or all. */
function accountsIn(conditions: TAutomationCondition[]): Set<string> | null {
  const named = conditions.flatMap((one) =>
    !one.is
      ? []
      : one.field === "account"
        ? one.values
        : one.field === "post"
          ? one.values.map(({ channelId }) => channelId)
          : []
  );
  return named.length > 0 ? new Set(named) : null;
}

/** Has the platforms tell us of comments, and keeps the posts it names. */
async function prepare(
  { conditions, actions }: z.output<typeof automationSchema>,
  kept: TPost[]
): Promise<Result<TPost[]>> {
  const named = accountsIn(conditions);
  const channels = (await Comments.accounts()).filter(
    ({ id }) => !named || named.has(id)
  );
  if (channels.length === 0) {
    return fail(
      named
        ? "This account is not connected"
        : "Connect Instagram, Facebook or TikTok first",
      422
    );
  }
  const messages = actions.some(({ type }) => type === "message");
  const posts: TPost[] = [];
  for (const channel of channels) {
    try {
      await Comments.listen(channel, { messages });
      for (const one of conditions) {
        if (one.field !== "post") continue;
        for (const { channelId, id } of one.values) {
          if (channelId !== channel.id) continue;
          const post =
            kept.find((old) => old.id === id && old.channelId === channelId) ??
            (await Comments.pictured(channel, id));
          if (post) posts.push(post);
        }
      }
    } catch (error) {
      const isUnified = accountOf(
        "instagram",
        channel.externalChannelId
      )?.login;
      const hint =
        channel.type === "INSTAGRAM"
          ? ` Its token needs ${isUnified ? "instagram_manage_comments" : "instagram_business_manage_comments"}.`
          : channel.type === "FACEBOOK"
            ? " Its token needs pages_read_engagement and pages_manage_engagement."
            : "";
      return fail(`${Comments.refusal(channel, error)}.${hint}`, 422);
    }
  }
  return ok(posts);
}

export async function setActive(
  id: string,
  isActive: boolean
): Promise<Result<null>> {
  const isThere = await AutomationRepository.update(id, { isActive });
  return isThere ? ok(null) : NOT_FOUND();
}

export async function remove(id: string): Promise<Result<null>> {
  return (await AutomationRepository.remove(id)) ? ok(null) : NOT_FOUND();
}
