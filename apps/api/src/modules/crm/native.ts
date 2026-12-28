import type { TShownNative } from "@palaloe/contracts";
import { asArray, asString, isObject } from "./read";

/**
 * Contacts, places, polls and orders as WhatsApp delivers them, through Meta
 * or the engine, in the one shape the inbox shows (contracts, native.ts).
 */

type TJson = Record<string, unknown>;

const asNumber = (value: unknown): number | null => {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : null;
};

/** Three letters, or it is not one, and nobody could write a price in it. */
const asCurrency = (value: unknown): string => {
  const code = asString(value)?.trim().toUpperCase() ?? "";
  if (code === "RP") return "IDR";
  return /^[A-Z]{3}$/.test(code) ? code : "IDR";
};

/** The first number on a card; a phone writes it in many ways. */
const phoneOn = (vcard: string | null) =>
  /^(?:item\d+\.)?TEL[^:\r\n]*:(.+)$/im.exec(vcard ?? "")?.[1]?.trim() ?? null;

function location(value: TJson, isLive = false): TShownNative | null {
  const latitude = asNumber(value.latitude);
  const longitude = asNumber(value.longitude);
  if (latitude === null || longitude === null) return null;
  const name = asString(value.name)?.slice(0, 120);
  const address = asString(value.address)?.slice(0, 250);
  return {
    type: "location",
    latitude,
    longitude,
    ...(name ? { name } : {}),
    ...(address ? { address } : {}),
    ...(isLive || value.is_live === true ? { isLive: true } : {}),
  };
}

/** The engine names the kind by the field it is in. */
export function fromEngine(payload: TJson): TShownNative | null {
  const cards = [payload.contact, ...asArray(payload.contacts_array)].filter(
    isObject
  );
  if (cards.length > 0) {
    return {
      type: "contact",
      people: cards.map((card) => ({
        name: asString(card.display_name) ?? "Contact",
        phone: asString(card.phone_number) ?? phoneOn(asString(card.vcard)),
      })),
    };
  }
  if (isObject(payload.location)) return location(payload.location);
  if (isObject(payload.live_location)) {
    return location(payload.live_location, true);
  }
  const { poll, product, order } = payload;
  if (isObject(poll) && poll.type === "creation") {
    return {
      type: "poll",
      question: asString(poll.question) ?? "Poll",
      options: asArray(poll.options)
        .map((option) => (isObject(option) ? asString(option.name) : null))
        .filter((option): option is string => option !== null),
      isMultiple: asNumber(poll.selectable_options_count) !== 1,
    };
  }
  // They count money in thousandths.
  const price = (amount: unknown, currency: unknown) => {
    const thousandths = asNumber(amount);
    return thousandths === null
      ? null
      : {
          amount: thousandths / 1000,
          currency: asCurrency(currency),
        };
  };
  if (isObject(product)) {
    return {
      type: "product",
      title: asString(product.title) ?? "Product",
      price: price(
        product.sale_price_amount_1000 ?? product.price_amount_1000,
        product.currency_code
      ),
      url: asString(product.url),
    };
  }
  if (isObject(order)) {
    return {
      type: "order",
      // What is in it, the phone alone can tell.
      items: [],
      count: asNumber(order.item_count) ?? 1,
      total: price(order.total_amount_1000, order.currency),
    };
  }
  return null;
}

/** What Meta calls it, and the message it is in. */
export function fromMeta(type: string, message: TJson): TShownNative | null {
  const value = message[type];
  if (type === "location" && isObject(value)) return location(value);
  if (type === "contacts") {
    const people = asArray(value).filter(isObject);
    if (people.length === 0) return null;
    return {
      type: "contact",
      people: people.map((person) => {
        const [first] = asArray(person.phones).filter(isObject);
        const name = isObject(person.name) ? person.name : {};
        return {
          name: asString(name.formatted_name) ?? "Contact",
          phone: asString(first?.wa_id) ?? asString(first?.phone),
        };
      }),
    };
  }
  if (type === "order" && isObject(value)) {
    const items = asArray(value.product_items)
      .filter(isObject)
      .map((item) => {
        const amount = asNumber(item.item_price);
        return {
          id: asString(item.product_retailer_id) ?? "Product",
          quantity: asNumber(item.quantity) ?? 1,
          price:
            amount === null
              ? null
              : { amount, currency: asCurrency(item.currency) },
        };
      });
    const priced = items.filter(({ price }) => price);
    return {
      type: "order",
      items,
      count: items.reduce((sum, { quantity }) => sum + quantity, 0),
      total:
        priced.length > 0 && priced.length === items.length
          ? {
              amount: items.reduce(
                (sum, { quantity, price }) =>
                  sum + quantity * (price?.amount ?? 0),
                0
              ),
              currency: priced[0]?.price?.currency ?? "IDR",
            }
          : null,
    };
  }
  return null;
}

/** What a tap on a button or a list says, as the customer saw it. */
export function tapped(type: string, message: TJson): string | null {
  const value = message[type];
  if (!isObject(value)) return null;
  // A quick reply under a campaign's template.
  if (type === "button") return asString(value.text);
  if (type !== "interactive") return null;
  const reply = [value.button_reply, value.list_reply].find(isObject);
  return reply ? asString(reply.title) : null;
}
