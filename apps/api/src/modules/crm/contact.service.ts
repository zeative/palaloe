import type {
  TCrmCreateContactRequest,
  TCrmUpdateContactRequest,
} from "@palaloe/contracts";
import { type Failure, fail, ok, type Result } from "$lib/result";
import * as ContactRepository from "./contact.repository";
import type { TContactListQuery } from "./crm.validation";

const NOT_FOUND = () => fail("Contact not found", 404);

export async function list(query: TContactListQuery): Promise<Result<unknown>> {
  return ok(await ContactRepository.list(query));
}

export async function getById(id: string): Promise<Result<unknown>> {
  const contact = await ContactRepository.findById(id);
  if (!contact) return NOT_FOUND();
  return ok(contact);
}

/** 409 when another contact already holds the number or the username. */
async function findHandleConflict(
  data: { noWhatsapp?: string | null; instagramUsername?: string | null },
  exceptId?: string
): Promise<Failure | null> {
  if (data.noWhatsapp) {
    const owner = await ContactRepository.findByWhatsapp(data.noWhatsapp, null);
    if (owner && owner.id !== exceptId) {
      return fail(`${owner.name} already uses this WhatsApp number`, 409, [
        { field: "noWhatsapp", message: "Already used by another contact" },
      ]);
    }
  }
  if (data.instagramUsername) {
    const owner = await ContactRepository.findByInstagramUsername(
      data.instagramUsername
    );
    if (owner && owner.id !== exceptId) {
      return fail(`${owner.name} already uses this Instagram username`, 409, [
        {
          field: "instagramUsername",
          message: "Already used by another contact",
        },
      ]);
    }
  }
  return null;
}

export async function create(
  data: TCrmCreateContactRequest
): Promise<Result<unknown>> {
  const conflict = await findHandleConflict(data);
  if (conflict) return conflict;
  const contact = await ContactRepository.create({
    name: data.name,
    category: data.category,
    label: data.label ?? "NEW_LEAD",
    noWhatsapp: data.category === "WHATSAPP" ? data.noWhatsapp : null,
    instagramUsername:
      data.category === "INSTAGRAM" ? data.instagramUsername : null,
    email: data.email ?? null,
    tags: data.tags ?? [],
  });
  return ok(contact);
}

export async function update(
  id: string,
  data: TCrmUpdateContactRequest
): Promise<Result<unknown>> {
  const existing = await ContactRepository.findRowById(id);
  if (!existing) return NOT_FOUND();
  const conflict = await findHandleConflict(data, id);
  if (conflict) return conflict;

  // An omitted key leaves the column alone; null clears it.
  const changes: Parameters<typeof ContactRepository.update>[1] = {};
  if (data.name !== undefined) changes.name = data.name;
  if (data.category !== undefined) changes.category = data.category;
  if (data.label !== undefined) changes.label = data.label;
  if (data.email !== undefined) changes.email = data.email;
  if (data.tags !== undefined) changes.tags = data.tags;
  if (data.instagramUsername !== undefined) {
    changes.instagramUsername = data.instagramUsername;
  }
  if (
    data.noWhatsapp !== undefined &&
    data.noWhatsapp !== existing.noWhatsapp
  ) {
    // The number is what WhatsApp addresses: once an admin changes it,
    // the stored WhatsApp user ID belongs to someone else.
    changes.noWhatsapp = data.noWhatsapp;
    changes.waUserId = null;
  }
  return ok(await ContactRepository.update(id, changes));
}

export async function remove(id: string): Promise<Result<unknown>> {
  const existing = await ContactRepository.findById(id);
  if (!existing) return NOT_FOUND();
  await ContactRepository.remove(id);
  return ok({ id });
}
