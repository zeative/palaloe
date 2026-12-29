import {
  CRM_AI_TOOLS,
  type TCrmAiTool,
  type TCrmAiToolConfig,
} from "@palaloe/contracts";
import type { OwnTool } from "$generated/prisma/client/client";
import type { TTool } from "$pkg/ai";
import * as Store from "$pkg/store";
import type { TChatPlatform } from "./ai-prompt";
import * as Deals from "./deals.service";
import * as Events from "./events.service";
import * as McpServers from "./mcp.service";
import * as OwnTools from "./own-tools.service";
import * as Tasks from "./tasks.service";
import * as ToolFiles from "./tool-files";

/**
 * What the AI may do while it answers a customer: look up products and the
 * customer's own orders in the connected store, hand the thread to a person, and
 * write down for the team that someone wants to buy or to be reminded.
 *
 * Nothing it does reaches past whoever it is talking to. Orders are only looked up
 * by the WhatsApp number of the chat, which WhatsApp vouches for, so a customer can
 * never read someone else's order by guessing its number; and a deal or a task is
 * always their own, a few at most, marked as the AI's.
 */

export type TToolContext = {
  platform: TChatPlatform;
  /** The customer's WhatsApp number, international digits, when known. */
  phone: string | null;
  contactId: string;
  /** Who on the team has the chat. */
  assignedTo: string | null;
  /** Set by escalate_to_human; the reply engine acts on it. */
  escalation: { reason: string } | null;
  /** What it was offered. A model can name others, and those stay shut. */
  offered: ReadonlySet<string>;
  /** Lookups that found something, for the reply's sources. */
  used: Set<TCrmAiTool>;
  /** The company's own (own-tools.service.ts), and which of them answered. */
  own: OwnTool[];
  /** Those of MCP servers, and until when they may take. */
  mcp: McpServers.TOffered[];
  until: number;
  usedOwn: Set<string>;
  /**
   * Files that were in an answer, for it to send. `first` is the number of the first
   * of them. Null where nothing can be sent: on the phone, and in a draft.
   */
  found: { files: ToolFiles.TToolFile[]; first: number } | null;
  chat: OwnTools.TToolChat;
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

/** The one they have open, or a new one: asking twice is not buying twice. */
async function saveDeal(args: Record<string, unknown>, ctx: TToolContext) {
  const name =
    typeof args.name === "string" ? args.name.trim().slice(0, 120) : "";
  if (!name) return { error: "Say what they want to buy" };
  const amount =
    typeof args.amount === "number" && args.amount > 0
      ? Math.min(args.amount, 1e13)
      : undefined;
  const open = await Deals.openOf(ctx.contactId);
  // What the team wrote down stays as it is.
  if (open && !open.isAutomatic) return { ok: true, note: "The team knows" };
  const saved = open
    ? await Deals.change(open.id, { name, amount }, { doer: Events.AI })
    : await Deals.add(
        {
          name,
          amount,
          contactId: ctx.contactId,
          ...(ctx.assignedTo ? { ownerId: ctx.assignedTo } : {}),
        },
        { doer: Events.AI }
      );
  return saved.ok ? { ok: true } : { error: saved.message };
}

/** "2026-12-30" or "2026-12-30 14:00", in WIB. */
export function whenIn(text: unknown, now = new Date()) {
  const found = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(
    typeof text === "string" ? text.trim() : ""
  );
  const at = found
    ? new Date(`${found[1]}T${found[2] ?? "09:00"}:00+07:00`)
    : null;
  if (!found || !at || Number.isNaN(at.getTime())) return null;
  const isAllDay = !found[2];
  const isToday =
    new Date(now.getTime() + 7 * 60 * 60_000).toISOString().slice(0, 10) ===
    found[1];
  if (at <= now && !(isAllDay && isToday)) return null;
  return { dueAt: at.toISOString(), isAllDay };
}

const REMINDERS_MAX = 5;
async function remindTeam(args: Record<string, unknown>, ctx: TToolContext) {
  const title =
    typeof args.what === "string" ? args.what.trim().slice(0, 200) : "";
  if (!title) return { error: "Say what the team has to do" };
  const when = whenIn(args.when);
  if (!when) return { error: "Give a day to come, like 2026-12-30 14:00" };
  if (await Tasks.isWaiting(ctx.contactId, title)) return { ok: true };
  if ((await Tasks.automaticFor(ctx.contactId)) >= REMINDERS_MAX) {
    return { error: "The team has enough reminders for this customer" };
  }
  const deal = await Deals.openOf(ctx.contactId);
  const saved = await Tasks.add(
    {
      title,
      ...when,
      contactId: ctx.contactId,
      dealId: deal?.id,
      assignedTo: ctx.assignedTo ?? deal?.ownerId ?? null,
    },
    Events.AI
  );
  return saved.ok ? { ok: true } : { error: saved.message };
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
  save_deal: {
    description:
      "Write down for the team that this customer wants to buy. Use it once they clearly do: they ask to order, to pay, for an offer or a quantity. Use it again when what they want or its total changes.",
    parameters: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "What they want, in a few words: '20 linen shirts'",
        },
        amount: {
          type: "number",
          description:
            "The total, when it is known from a tool or the chat; leave it out otherwise",
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
    needsStore: false,
    run: saveDeal,
  },
  remind_team: {
    description:
      "Remind the team to do something for this customer later: call or write back at a time they asked for, send an offer, check a payment.",
    parameters: {
      type: "object",
      properties: {
        what: {
          type: "string",
          description: "What to do, for a colleague: 'Send the price list'",
        },
        when: {
          type: "string",
          description:
            "The day, and the time when it matters, in WIB: '2026-12-30' or '2026-12-30 14:00'",
        },
      },
      required: ["what", "when"],
      additionalProperties: false,
    },
    needsStore: false,
    run: remindTeam,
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

/** What it writes down: not for a draft, which is only being tried out. */
const WRITES: readonly TCrmAiTool[] = ["save_deal", "remind_team"];
/**
 * The tools without some: `without` a colleague at hand, anyone to sell to, or one
 * customer whose orders these are.
 */
export const without = (
  tools: TTool[],
  {
    handOver = false,
    writes = false,
    orders = false,
  }: { handOver?: boolean; writes?: boolean; orders?: boolean }
) =>
  tools.filter(({ function: { name } }) => {
    if (handOver && name === "escalate_to_human") return false;
    if (orders && name === "check_order") return false;
    return !(writes && (WRITES as readonly string[]).includes(name));
  });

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

/** Files of all the tools of one answer. */
const MOST_FOUND = 30;

/** Runs one tool call; a failure is answered to the model, not thrown. */
export async function runTool(
  name: string,
  rawArguments: string,
  ctx: TToolContext
): Promise<string> {
  const isOffered = ctx.offered.has(name);
  const spec =
    isOffered && Object.hasOwn(TOOL_CATALOG, name)
      ? TOOL_CATALOG[name as TCrmAiTool]
      : undefined;
  const own =
    isOffered && !spec ? ctx.own.find(({ key }) => key === name) : undefined;
  const mcp =
    isOffered && !spec && !own
      ? ctx.mcp.find(({ as }) => as === name)
      : undefined;
  if (!spec && !own && !mcp) {
    return JSON.stringify({ error: `Unknown tool ${name}` });
  }
  let args: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(rawArguments || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      args = parsed as Record<string, unknown>;
    }
  } catch {
    return JSON.stringify({ error: "The arguments were not valid JSON" });
  }
  if (own || mcp) {
    const said = own
      ? await OwnTools.run(own, args, ctx)
      : await McpServers.run(mcp as McpServers.TOffered, args, ctx);
    if (said.isFine) {
      ctx.usedOwn.add(
        own ? own.name : `${mcp?.server.name}: ${mcp?.tool.title}`
      );
    }
    if (said.handOver) ctx.escalation = { reason: said.handOver };
    if (!said.isFine || !ctx.found) return said.answer;
    const files = said.files.slice(0, MOST_FOUND - ctx.found.files.length);
    const lines = ToolFiles.linesOf(
      files,
      ctx.found.first + ctx.found.files.length
    );
    ctx.found.files.push(...files);
    return `${said.answer}${lines}`;
  }
  try {
    return JSON.stringify(await (spec as TToolSpec).run(args, ctx)).slice(
      0,
      8000
    );
  } catch {
    return JSON.stringify({ error: "The lookup failed; try again later" });
  }
}
