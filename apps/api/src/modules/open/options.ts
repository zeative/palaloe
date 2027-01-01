import {
  FIELD_SUBJECTS,
  openChannelOf,
  type TField,
  type TOpenOptions,
} from "@palaloe/contracts";
import { ok, type Result } from "$lib/result";
import * as Stages from "$modules/crm/deal-stages.service";
import * as Fields from "$modules/crm/fields.service";
import * as Labels from "$modules/crm/labels.service";
import { isSample } from "$modules/crm/sample-id";
import { seesAccount } from "$modules/crm/sight";
import { prisma } from "$pkg/prisma";

/** The names everything else goes by. */
export async function options(): Promise<Result<TOpenOptions>> {
  const labels = await Labels.list();
  if (!labels.ok) return labels;
  const fields = await Fields.of();
  const of = (subject: TField["subject"]) =>
    fields
      .filter((field) => field.subject === subject)
      .map(({ name, kind, options }) => ({ name, kind, options }));
  const team = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: { fullName: true, email: true },
  });
  const accounts = await prisma.crmChannel.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, type: true },
  });
  return ok({
    stages: labels.data.stages.map(({ name }) => name),
    dealStages: (await Stages.all()).map(({ name }) => name),
    tags: labels.data.tags.map(({ name }) => name),
    fields: Object.fromEntries(
      FIELD_SUBJECTS.map((subject) => [subject, of(subject)])
    ) as TOpenOptions["fields"],
    currency: await Stages.currency(),
    team: team.map(({ fullName, email }) => ({ name: fullName, email })),
    accounts: accounts
      .filter(({ id }) => !isSample(id) && seesAccount(id))
      .map(({ id, name, type }) => ({
        id,
        name,
        channel: openChannelOf(type),
      })),
  });
}
