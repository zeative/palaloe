import { MEMORIES_MAX, MEMORY_MAX, type TCrmMemory } from "@palaloe/contracts";
import { ulid } from "ulid";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { prisma } from "$pkg/prisma";
import * as ContactRepository from "./contact.repository";
import { personOf } from "./person";

/**
 * What the AI remembers of people: what they said about themselves that still helps
 * the next time. It is theirs alone. What someone told it in a chat of their own is not
 * brought up in a group, and it goes when the contact is deleted.
 */

/** Of one answer: more is taking minutes. */
const MOST_AT_ONCE = 5;

export type TMemory = { id: string; fact: string };

export const of = (person: string, { inGroup }: { inGroup: boolean }) =>
  prisma.crmMemory
    .findMany({
      where: { person, ...(inGroup ? { inGroup: true } : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MEMORIES_MAX,
      select: { id: true, fact: true },
    })
    .then((rows): TMemory[] => rows.reverse());

const tidy = (fact: string) =>
  fact.replace(/\s+/g, " ").trim().slice(0, MEMORY_MAX);

export async function learn(
  person: string,
  {
    facts,
    forgotten,
    inGroup,
  }: { facts: string[]; forgotten: string[]; inGroup: boolean }
): Promise<void> {
  if (forgotten.length > 0) {
    await prisma.crmMemory.deleteMany({
      where: { person, id: { in: forgotten } },
    });
  }
  const said = facts.map(tidy).filter(Boolean).slice(0, MOST_AT_ONCE);
  if (said.length === 0) return;
  const all = await prisma.crmMemory.findMany({
    where: { person },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, fact: true },
  });
  const known = new Set(all.map(({ fact }) => fact.toLowerCase()));
  const fresh = [...new Set(said)].filter(
    (fact) => !known.has(fact.toLowerCase())
  );
  if (fresh.length === 0) return;
  const now = Date.now();
  await prisma.crmMemory.createMany({
    data: fresh.map((fact, i) => ({
      id: ulid(),
      person,
      fact,
      inGroup,
      // They are told by number, so they keep their order.
      createdAt: new Date(now + i),
    })),
  });
  const over = all.length + fresh.length - MEMORIES_MAX;
  if (over > 0) {
    await prisma.crmMemory.deleteMany({
      where: { id: { in: all.slice(0, over).map(({ id }) => id) } },
    });
  }
}

/** How many people it remembers something of: those in groups are on no page. */
export const people = async () =>
  (await prisma.crmMemory.groupBy({ by: ["person"] })).length;

export async function forgetAll(): Promise<Result<null>> {
  await prisma.crmMemory.deleteMany();
  await Activity.note("memories_cleared");
  return ok(null);
}

// --- On the page of a contact ----------------------------------------------------------

const NOT_FOUND = () => fail("Contact not found", 404);

export async function list(contactId: string): Promise<Result<TCrmMemory[]>> {
  const contact = await ContactRepository.findRowById(contactId);
  if (!contact) return NOT_FOUND();
  const rows = await prisma.crmMemory.findMany({
    where: { person: personOf({ contact }) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, fact: true, createdAt: true },
  });
  return ok(
    rows.map(({ createdAt, ...rest }) => ({
      ...rest,
      createdAt: createdAt.toISOString(),
    }))
  );
}

export async function remove(
  contactId: string,
  id: string
): Promise<Result<null>> {
  const contact = await ContactRepository.findRowById(contactId);
  if (!contact) return NOT_FOUND();
  const { count } = await prisma.crmMemory.deleteMany({
    where: { id, person: personOf({ contact }) },
  });
  return count > 0 ? ok(null) : fail("This is gone already", 404);
}
