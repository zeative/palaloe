import type { TCrmCustomerLink } from "@palaloe/contracts";
import { fail, ok, type Result } from "$lib/result";
import { log } from "$pkg/logger";
import * as Store from "$pkg/store";
import * as ContactRepository from "./contact.repository";

const RECENT_ORDERS = 10;

const NOTHING: Omit<TCrmCustomerLink, "connected"> = {
  matchedBy: [],
  customer: null,
  orderCount: 0,
  paidTotal: null,
  orders: [],
};

/**
 * Who this chat is in the connected store: the customer and their orders,
 * found by the contact's WhatsApp number and email. A match is a lead for the
 * agent, not proof of identity: anyone can type any number at checkout, so the
 * inbox shows how it was made.
 */
export async function forContact(
  contactId: string
): Promise<Result<TCrmCustomerLink>> {
  const contact = await ContactRepository.findRowById(contactId);
  if (!contact) {
    return fail("Contact not found", 404);
  }
  if (!Store.isStoreConfigured()) {
    return ok({ connected: false, ...NOTHING });
  }

  const phone = contact.noWhatsapp;
  const email = contact.email?.trim().toLowerCase() || null;
  if (!phone && !email) {
    return ok({ connected: true, ...NOTHING });
  }

  try {
    const found = await Store.findCustomer({ phone, email });
    return ok({
      connected: true,
      matchedBy: found.matchedBy,
      customer: found.customer
        ? {
            id: found.customer.id,
            name: found.customer.name,
            email: found.customer.email ?? null,
          }
        : null,
      orderCount: found.orderCount,
      paidTotal: found.paidTotal ?? null,
      orders: found.orders.slice(0, RECENT_ORDERS).map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        totalAmount: order.total,
        currency: order.currency,
        itemCount: order.items.length,
        createdAt: order.placedAt,
      })),
    });
  } catch (error) {
    const reason =
      error instanceof Store.StoreError
        ? error.message
        : "The store lookup failed";
    log.warn("Store customer lookup failed", { contactId, reason });
    return fail(reason, 422);
  }
}
