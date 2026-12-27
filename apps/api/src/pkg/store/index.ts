import { z } from "zod";
import { isOn, keysOf, type TConnectionKeys } from "$pkg/connections";

/**
 * The shop's own system: its products, and the orders of one customer.
 *
 * Palaloe does not keep a catalogue or orders. A shop that wants the AI to
 * answer "is it in stock?" and "where is my order?" serves two read-only
 * endpoints (docs/store-connection.md), and this client calls them with
 * the shop's key as a bearer token.
 *
 * Optional like every $pkg integration: without a store a call throws
 * StoreNotConfiguredError and nothing leaves this process.
 */

const TIMEOUT_MS = 8_000;

export class StoreNotConfiguredError extends Error {
  constructor() {
    super("No store is connected");
    this.name = "StoreNotConfiguredError";
  }
}

/** The store answered with an error, or with something this cannot read. */
export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreError";
  }
}

const text = z.string().trim().max(2000);
const currency = z
  .string()
  .regex(/^[A-Z]{3}$/, "an ISO 4217 code, e.g. IDR")
  .refine((code) => {
    try {
      new Intl.NumberFormat("en", { style: "currency", currency: code });
      return true;
    } catch {
      return false;
    }
  });

const productSchema = z.object({
  name: text,
  description: text.nullish(),
  category: text.nullish(),
  /** In whole currency units: 129000 is Rp129,000 and 12.5 is $12.50. */
  price: z.number().nonnegative(),
  currency,
  inStock: z.boolean(),
  /** Sizes, colours or variants that can be bought now. */
  options: z.array(text).max(50).default([]),
  url: z.url().nullish(),
});
export type TStoreProduct = z.infer<typeof productSchema>;

const orderSchema = z.object({
  id: text,
  orderNumber: text,
  /** The store's own wording, shown as it is: "Shipped", "Awaiting payment". */
  status: text,
  total: z.number().nonnegative(),
  currency,
  /** One line per item, e.g. "2× Linen shirt (M)". */
  items: z.array(text).max(100).default([]),
  placedAt: z.iso.datetime({ offset: true }),
  /** Anything else worth telling the customer: courier, payment deadline. */
  details: z.record(z.string(), text).default({}),
  trackingNumber: text.nullish(),
});
export type TStoreOrder = z.infer<typeof orderSchema>;

const customerSchema = z.object({
  matchedBy: z.array(z.enum(["phone", "email"])).default([]),
  customer: z.object({ id: text, name: text, email: text.nullish() }).nullish(),
  orderCount: z.number().int().nonnegative(),
  paidTotal: z.object({ amount: z.number().nonnegative(), currency }).nullish(),
  /** Newest first. */
  orders: z.array(orderSchema).max(50),
});
export type TStoreCustomer = z.infer<typeof customerSchema>;

async function get<T>(
  path: string,
  params: Record<string, string | undefined>,
  schema: z.ZodType<T>,
  keys: TConnectionKeys["store"] | null = keysOf("store")
): Promise<T> {
  if (!keys) throw new StoreNotConfiguredError();
  const url = new URL(`${keys.url.replace(/\/+$/, "")}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${keys.key}`,
        Accept: "application/json",
      },
      // The key must not follow a redirect to another host.
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new StoreError(
      error instanceof Error && error.name === "TimeoutError"
        ? "The store did not answer in time"
        : "The store could not be reached"
    );
  }
  if (!response.ok) {
    throw new StoreError(`The store answered HTTP ${response.status}`);
  }

  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new StoreError(
      `The store's answer to ${path} does not match the contract: ${issue?.path.join(".") || "body"} ${issue?.message ?? ""}`.trim()
    );
  }
  return parsed.data;
}

/** The best matches for what a customer is looking for. */
export async function searchProducts(
  query: string,
  limit = 5,
  keys?: TConnectionKeys["store"]
) {
  const { products } = await get(
    "/products",
    { query, limit: String(limit) },
    z.object({ products: z.array(productSchema).max(50) }),
    keys
  );
  return products.slice(0, limit);
}

/** The customer behind a phone number (international digits) or an email. */
export async function findCustomer(by: {
  phone?: string | null;
  email?: string | null;
}): Promise<TStoreCustomer> {
  return get(
    "/customer",
    { phone: by.phone ?? undefined, email: by.email ?? undefined },
    customerSchema
  );
}

/** Whether the shop's own products and orders can be looked up. */
export const isStoreConfigured = () => isOn("store");
