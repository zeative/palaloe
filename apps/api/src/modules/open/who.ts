import type { TFieldSubject, TFieldValue, TOpenWho } from "@palaloe/contracts";
import type { CrmContact } from "$generated/prisma/client/client";
import { type Failure, fail, ok, type Result } from "$lib/result";
import * as Fields from "$modules/crm/fields.service";
import * as Sight from "$modules/crm/sight";
import { prisma } from "$pkg/prisma";

/** Finds what a system of the company's own means by a name, a number or its own ID. */

const isLike = (value: string) =>
  ({ equals: value, mode: "insensitive" }) as const;
const unknown = (field: string, message: string): Failure =>
  fail(message, 422, [{ field, message }]);

/** A group is a chat, and nobody. */
export const byHandle = async (who: TOpenWho): Promise<CrmContact | null> => {
  const { id, externalId, phone, email, instagram, discord } = who;
  return prisma.crmContact.findFirst({
    where: {
      isGroup: false,
      AND: Sight.people(),
      ...(id
        ? { id }
        : externalId
          ? { externalId }
          : phone
            ? { noWhatsapp: phone }
            : instagram
              ? { instagramUsername: isLike(instagram) }
              : discord
                ? { discordUsername: isLike(discord) }
                : { email: isLike(email as string) }),
    },
    orderBy: { createdAt: "asc" },
  });
};

export async function contactOf(
  who: TOpenWho,
  field = "contact"
): Promise<Result<CrmContact>> {
  const found = await byHandle(who);
  return found
    ? ok(found)
    : fail(
        "Nobody like that is here. Save them first: POST /v1/contacts",
        404,
        [{ field, message: "Nobody like that is here" }]
      );
}

type TNamed = { id: string; name: string };
/** By name, whatever the case, or by its id. */
function pick(all: TNamed[], name: string, field: string): Result<string> {
  const wanted = name.toLowerCase();
  const found =
    all.find((one) => one.name.toLowerCase() === wanted) ??
    all.find((one) => one.id === name);
  return found
    ? ok(found.id)
    : unknown(
        field,
        `There is no stage "${name}". There is: ${all.map((one) => one.name).join(", ") || "none"}`
      );
}

const order = { orderBy: { position: "asc" as const } };
export const stage = async (name: string) =>
  pick(await prisma.crmStage.findMany(order), name, "stage");
export const dealStage = async (name: string) =>
  pick(await prisma.crmDealStage.findMany(order), name, "stage");

/** Someone on the team, by their email. */
export async function member(
  email: string,
  field: string
): Promise<Result<string>> {
  const found = await prisma.user.findUnique({ where: { email } });
  return found
    ? ok(found.id)
    : unknown(field, `Nobody on the team has the address ${email}`);
}

/** The shop's own fields, from their names to our ids. */
export async function fields(
  subject: TFieldSubject,
  values: Record<string, TFieldValue | null>
): Promise<Result<Record<string, TFieldValue | null>>> {
  const all = await Fields.of(subject);
  const byId: Record<string, TFieldValue | null> = {};
  for (const [name, value] of Object.entries(values)) {
    const wanted = name.trim().toLowerCase();
    const found =
      all.find((one) => one.name.toLowerCase() === wanted) ??
      all.find((one) => one.id === name);
    if (!found) {
      return unknown(
        `fields.${name}`,
        `There is no field "${name}". Add it under Settings, Fields`
      );
    }
    byId[found.id] = value;
  }
  return ok(byId);
}
