import {
  CRM_AI_TOOLS,
  type TCrmAiTool,
  type TCrmAiToolConfig,
} from "@palaloe/contracts";
import type { TTool } from "$pkg/openai";
import * as Store from "$pkg/store";
import type { TChatPlatform } from "./ai-prompt";

/**
 * What the AI may do while it answers a customer: look up products and the
 * customer's own orders in the connected store, and hand the thread to a
 * person.
 *
 * Every tool reads; none changes anything. Orders are only looked up by the
 * WhatsApp number of the chat, which WhatsApp vouches for, so a customer can
 * never read someone else's order by guessing its number.
 */

export type TToolContext = {
  platform: TChatPlatform;
  /** The customer's WhatsApp number, international digits, when known. */
  phone: string | null;
  /** Set by escalate_to_human; the reply engine acts on it. */
  escalation: { reason: string } | null;
  /** Lookups that found something, for the reply's sources. */
  used: Set<TCrmAiTool>;
};

type TToolSpec = {
  description: string;
  parameters: Record<string, unknown>;
  /** Works only with a store connected (STORE_API_URL). */
  needsStore: boolean;
  run: (args: Record<string, unknown>, ctx: TToolContext) => Promise<unknown>;
};

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).format(amount);

async function searchProducts(
  args: Record<string, unknown>,
  ctx: TToolContext
) {
  const query = typeof args.query === "string" ? args.query.trim() : "";
  const products = await Store.searchProducts(query.slice(0, 200));
  if (products.length > 0) ctx.used.add("search_products");
  return {
    found: products.length,
    products: products.map((product) => ({
      name: product.name,
      description: product.description?.slice(0, 500) ?? null,
      category: product.category ?? null,
      price: money(product.price, product.currency),
      inStock: product.inStock,
      availableOptions: product.options,
      link: product.url ?? null,
    })),
  };
}

function describeOrder(order: Store.TStoreOrder) {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    placedAt: order.placedAt,
    total: money(order.total, order.currency),
    items: order.items,
    trackingNumber: order.trackingNumber ?? null,
    ...order.details,
  };
}

async function checkOrder(args: Record<string, unknown>, ctx: TToolContext) {
  if (ctx.platform !== "WHATSAPP" || !ctx.phone) {
    return {
      error:
        "Orders can only be looked up from the WhatsApp number used at checkout. Ask the customer to message us on WhatsApp from that number.",
    };
  }
  const { orders } = await Store.findCustomer({ phone: ctx.phone });
  const requested =
    typeof args.order_number === "string"
      ? args.order_number.trim().toUpperCase()
      : "";

  if (requested) {
    const order = orders.find(
      (candidate) => candidate.orderNumber.toUpperCase() === requested
    );
    // The same answer whether the order is someone else's or missing.
    if (!order) {
      return {
        error: `No order ${requested} was placed with this WhatsApp number.`,
      };
    }
    ctx.used.add("check_order");
    return { order: describeOrder(order) };
  }

  if (orders.length === 0) {
    return { error: "No orders were placed with this WhatsApp number." };
  }
  ctx.used.add("check_order");
  return { recentOrders: orders.slice(0, 3).map(describeOrder) };
}

async function escalate(args: Record<string, unknown>, ctx: TToolContext) {
  const reason =
    typeof args.reason === "string" && args.reason.trim()
      ? args.reason.trim().slice(0, 300)
      : "The customer asked for a person";
  ctx.escalation = { reason };
  return {
    ok: true,
    instruction:
      "A team member will take over this chat. Tell the customer briefly, and do not promise a time.",
  };
}

export const TOOL_CATALOG: Record<TCrmAiTool, TToolSpec> = {
  search_products: {
    description:
      "Search the shop's products. Returns prices, the options in stock and a link. Use it before stating any price, option or availability.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "What the customer is looking for, e.g. 'black linen shirt'",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    needsStore: true,
    run: searchProducts,
  },
  check_order: {
    description:
      "Look up the customer's own orders: status, items, delivery and tracking number. Only orders placed with the WhatsApp number of this chat are visible.",
    parameters: {
      type: "object",
      properties: {
        order_number: {
          type: "string",
          description:
            "The order number if the customer gave one; leave empty for their latest orders",
        },
      },
      additionalProperties: false,
    },
    needsStore: true,
    run: checkOrder,
  },
  escalate_to_human: {
    description:
      "Hand the chat to a person. Use it when the customer asks for a person, is upset, wants a refund, exchange or cancellation, reports a problem with an order or payment, or asks something you cannot answer from what you know.",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description: "One short sentence for the team on why",
        },
      },
      required: ["reason"],
      additionalProperties: false,
    },
    needsStore: false,
    run: escalate,
  },
};

/** Whether a tool can run with what this deployment is connected to. */
const isAvailable = (name: TCrmAiTool) =>
  !TOOL_CATALOG[name].needsStore || Store.isStoreConfigured();

/** Every tool, on and available to auto-replies unless set otherwise. */
export function mergeToolConfigs(stored: unknown): TCrmAiToolConfig[] {
  const saved = new Map<string, TCrmAiToolConfig>();
  if (Array.isArray(stored)) {
    for (const item of stored) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as TCrmAiToolConfig).name === "string"
      ) {
        saved.set((item as TCrmAiToolConfig).name, item as TCrmAiToolConfig);
      }
    }
  }
  return CRM_AI_TOOLS.map((name) => {
    const item = saved.get(name);
    return {
      name,
      enabled: typeof item?.enabled === "boolean" ? item.enabled : true,
      accessLevel: item?.accessLevel === "INTERNAL" ? "INTERNAL" : "EXTERNAL",
      description: TOOL_CATALOG[name].description,
      available: isAvailable(name),
    };
  });
}

/** The tools offered to a customer-facing reply, as OpenAI functions. */
export function customerTools(configs: TCrmAiToolConfig[]): TTool[] {
  return configs
    .filter(
      (config) =>
        config.enabled &&
        config.accessLevel === "EXTERNAL" &&
        isAvailable(config.name)
    )
    .map((config) => ({
      type: "function" as const,
      function: {
        name: config.name,
        description: TOOL_CATALOG[config.name].description,
        parameters: TOOL_CATALOG[config.name].parameters,
      },
    }));
}

/** Runs one tool call; a failure is answered to the model, not thrown. */
export async function runTool(
  name: string,
  rawArguments: string,
  ctx: TToolContext
): Promise<string> {
  const spec = (TOOL_CATALOG as Record<string, TToolSpec | undefined>)[name];
  if (!spec) return JSON.stringify({ error: `Unknown tool ${name}` });
  let args: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(rawArguments || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      args = parsed as Record<string, unknown>;
    }
  } catch {
    return JSON.stringify({ error: "The arguments were not valid JSON" });
  }
  try {
    return JSON.stringify(await spec.run(args, ctx)).slice(0, 8000);
  } catch {
    return JSON.stringify({ error: "The lookup failed; try again later" });
  }
}
