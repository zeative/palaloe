import type { TMailService } from "@palaloe/contracts";
import type { TConnectionKeys } from "$pkg/connections";

/**
 * Services that send and take in mail for a domain, where a key is all it
 * takes: there is no mailbox behind it, so no password either. What came in is
 * asked for rather than announced, so it works on a server nobody can reach.
 *
 * resend.com/docs/api-reference and docs.mailtrap.io/developers/inbound
 */

/** The service does not take the key, or cannot do what is asked: at which field. */
export class ServiceRefused extends Error {
  constructor(
    message: string,
    readonly field: "key" | "address" = "key"
  ) {
    super(message);
  }
}
export class ServiceError extends Error {}

export type TWaiting = {
  id: string;
  at: Date;
  /** Everyone it is addressed to, lower case. */
  to: string[];
};
/** Of the domain: where its mail has to be sent to end up at the service. */
export type TIncoming = { host: string; priority: number };

type TService = {
  name: string;
  smtp: { server: string; user: string };
  /** Whether it can be used for this address, and what has to be kept for that. */
  prepare: (
    key: string,
    address: string
  ) => Promise<{ inbox?: string; forwardTo?: string }>;
  /** What came in since then, the oldest first. */
  since: (keys: TKeys, after: Date) => Promise<TWaiting[]>;
  /** One of them as it was sent. */
  raw: (keys: TKeys, id: string) => Promise<Uint8Array>;
  incoming: (keys: TKeys) => Promise<TIncoming | null>;
};
type TKeys = { address: string; key: string; inbox?: string };
type TJson = Record<string, unknown>;

const MAX_BYTES = 30 * 1024 * 1024;
/** Of a hundred each, for a server that was away for a while. */
const MAX_PAGES = 10;
const domainOf = (address: string) =>
  address.slice(address.lastIndexOf("@") + 1);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const rows = (value: unknown) => (Array.isArray(value) ? value : []) as TJson[];
const people = (...lists: unknown[]) =>
  lists.flat().map((one) => {
    const address = text(one);
    return (/<([^>]+)>/.exec(address)?.[1] ?? address).toLowerCase();
  });

async function ask(
  service: string,
  url: string,
  key: string,
  method = "GET",
  body?: TJson
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ServiceError(`${service} did not answer`);
  }
  const json = (await res.json().catch(() => null)) as TJson | null;
  if (res.ok) return json;
  if (res.status === 401 || res.status === 403) {
    throw new ServiceRefused(
      json?.name === "restricted_api_key"
        ? "This key can only send. Make one with full access."
        : `${service} refused this key`
    );
  }
  throw new ServiceError(
    `${service} says: ${text(json?.message) || text(json?.error) || `HTTP ${res.status}`}`
  );
}

async function fetched(service: string, url: string): Promise<Uint8Array> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new ServiceError(`${service} did not hand over a mail`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Cut like the mailbox does with one this long: its text comes first.
  return bytes.subarray(0, MAX_BYTES);
}

const missing = (service: string, address: string) =>
  new ServiceRefused(
    `${domainOf(address)} isn't at ${service} yet. Add it there first.`,
    "address"
  );
const unverified = (service: string, address: string) =>
  new ServiceRefused(
    `${service} hasn't verified ${domainOf(address)} yet`,
    "address"
  );

// --- Resend ---------------------------------------------------------------------

const RESEND = "https://api.resend.com";
const resend = (key: string, path: string, method?: string, body?: TJson) =>
  ask("Resend", `${RESEND}${path}`, key, method, body) as Promise<TJson>;

const domainAtResend = async (key: string, address: string) =>
  rows((await resend(key, "/domains?limit=100")).data).find(
    ({ name }) => name === domainOf(address)
  );

// --- Mailtrap -------------------------------------------------------------------

const MAILTRAP = "https://mailtrap.io/api";
const mailtrap = (key: string, path: string, method?: string, body?: TJson) =>
  ask("Mailtrap", `${MAILTRAP}${path}`, key, method, body);

const domainAtMailtrap = async (key: string, address: string) => {
  const all = await mailtrap(key, "/domains");
  return rows(Array.isArray(all) ? all : (all as TJson).data).find(
    ({ domain_name }) => domain_name === domainOf(address)
  );
};
const FOLDER = "Palaloe";

/** The one for this address, made when there is none. */
async function inboxAtMailtrap(key: string, address: string, domain: TJson) {
  const folders = rows(await mailtrap(key, "/inbound/folders"));
  for (const { id } of folders) {
    const inbox = rows(
      await mailtrap(key, `/inbound/folders/${id}/inboxes`)
    ).find(
      (one) => one.name === address || one.address === `*@${domainOf(address)}`
    );
    if (inbox) return inbox;
  }
  const folder =
    folders.find(({ name }) => name === FOLDER) ??
    ((await mailtrap(key, "/inbound/folders", "POST", {
      name: FOLDER,
    })) as TJson);
  return (await mailtrap(key, `/inbound/folders/${folder.id}/inboxes`, "POST", {
    name: address,
    // The whole domain comes here; without that it gets an address to forward to.
    ...(domain.inbound_enabled === true ? { domain_id: domain.id } : {}),
  })) as TJson;
}

/** Who carries what is written from an address, and how we sign in there. */
export const smtpOf = (keys: TConnectionKeys["mailbox"]) =>
  keys.via
    ? { ...SERVICES[keys.via].smtp, password: keys.key }
    : {
        server: keys.smtp,
        user: keys.user ?? keys.address,
        password: keys.password,
      };

export const SERVICES: Record<TMailService, TService> = {
  resend: {
    name: "Resend",
    smtp: { server: "smtp.resend.com:465", user: "resend" },
    prepare: async (key, address) => {
      const domain = await domainAtResend(key, address);
      if (!domain) throw missing("Resend", address);
      if (["not_started", "pending", "failed"].includes(text(domain.status))) {
        throw unverified("Resend", address);
      }
      const { receiving } = (domain.capabilities ?? {}) as TJson;
      if (receiving !== "enabled") {
        await resend(key, `/domains/${domain.id}`, "PATCH", {
          capabilities: { receiving: "enabled" },
        });
      }
      return {};
    },
    since: async ({ key }, after) => {
      const query = new URLSearchParams({
        limit: "100",
        start_date: after.toISOString(),
      });
      const all: TJson[] = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const list = await resend(key, `/emails/receiving?${query}`);
        const mails = rows(list.data);
        all.push(...mails);
        const last = mails.at(-1);
        if (list.has_more !== true || !last) break;
        query.set("after", text(last.id));
      }
      return all
        .map((one) => ({
          id: text(one.id),
          at: new Date(text(one.created_at)),
          to: people(one.to, one.cc, one.bcc),
        }))
        .reverse();
    },
    raw: async ({ key }, id) => {
      const mail = await resend(key, `/emails/receiving/${id}`);
      const { download_url } = (mail.raw ?? {}) as TJson;
      return fetched("Resend", text(download_url));
    },
    incoming: async ({ key, address }) => {
      const domain = await domainAtResend(key, address);
      if (!domain) return null;
      const { records } = await resend(key, `/domains/${domain.id}`);
      const record = rows(records).find(
        (one) => one.type === "MX" && one.record !== "SPF"
      );
      return record
        ? { host: text(record.value), priority: Number(record.priority) || 10 }
        : null;
    },
  },
  mailtrap: {
    name: "Mailtrap",
    smtp: { server: "live.smtp.mailtrap.io:587", user: "api" },
    prepare: async (key, address) => {
      const domain = await domainAtMailtrap(key, address);
      if (!domain) throw missing("Mailtrap", address);
      if (domain.dns_verified !== true) throw unverified("Mailtrap", address);
      const inbox = await inboxAtMailtrap(key, address, domain);
      const own = text(inbox.address);
      return {
        inbox: String(inbox.id),
        ...(own.startsWith("*@") ? {} : { forwardTo: own }),
      };
    },
    since: async ({ key, inbox }, after) => {
      const all: TJson[] = [];
      let from = "";
      for (let page = 0; page < MAX_PAGES; page++) {
        const list = (await mailtrap(
          key,
          `/inbound/inboxes/${inbox}/messages${from}`
        )) as TJson;
        const mails = rows(list.data);
        all.push(...mails);
        const last = mails.at(-1);
        // The newest come first: from here on they are known.
        if (!list.last_id || !last) break;
        if (new Date(text(last.received_at)) < after) break;
        from = `?last_id=${encodeURIComponent(text(list.last_id))}`;
      }
      return all
        .map((one) => ({
          id: text(one.id),
          at: new Date(text(one.received_at)),
          to: people(one.to, one.cc, one.bcc),
        }))
        .filter(({ at }) => at >= after)
        .reverse();
    },
    raw: async ({ key, inbox }, id) => {
      const mail = (await mailtrap(
        key,
        `/inbound/inboxes/${inbox}/messages/${encodeURIComponent(id)}`
      )) as TJson;
      return fetched("Mailtrap", text(mail.raw_message_url));
    },
    incoming: async ({ key, address }) => {
      const domain = await domainAtMailtrap(key, address);
      const record = rows(domain?.dns_records).find(
        ({ type, key: name }) => type === "MX" || /inbound|mx/i.test(text(name))
      );
      const [, priority, host] =
        /^(?:(\d+)\s+)?(\S+?)\.?$/.exec(text(record?.value)) ?? [];
      return host ? { host, priority: Number(priority) || 10 } : null;
    },
  },
};
