/**
 * A company's own service for Palaloe, whole: a tool for the AI, a check on its
 * replies, and what happens in the CRM. Nothing to install:
 *
 *   SIGNING_KEY=whsec_… node server.mjs
 *
 * The key is under Settings, Webhooks. Then in Palaloe, with the address of this
 * server in front:
 *
 *   AI, Tools          /tools/check-membership   asks for "Member number"
 *   AI, Chats          /reply-check
 *   Settings, Webhooks /events
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const { SIGNING_KEY = "", PORT = "4000" } = process.env;

// Without it, anyone could sign what they send.
if (!SIGNING_KEY.startsWith("whsec_")) {
  console.error("Set SIGNING_KEY. It is under Settings, Webhooks.");
  process.exit(1);
}
/** More than Palaloe ever sends. */
const MAX_BODY = 1024 * 1024;

/** Stands in for the company's own database. */
const MEMBERS = {
  "A-102": { phone: "6281234567890", plan: "Gold", until: "2027-03-01" },
};
/** What nobody here may promise a customer. */
const NEVER_SAID = [/\bguarantee(d|s)?\b/i, /\bpasti (untung|profit|cuan)\b/i];

const routes = {
  /**
   * `customer.phone` and `chat.from` are the customer's own number, as WhatsApp says.
   * What is in `arguments` is what someone typed: never show one person's details to
   * another because they knew a number.
   */
  "/tools/check-membership": ({ arguments: given, chat }) => {
    const member = MEMBERS[given.member_number];
    if (!member) return { found: false };
    if (member.phone !== chat.from) {
      return {
        found: true,
        note: "This is not the number we have for this member. Say nothing about the membership.",
        // A person goes on with this chat, and reads why.
        handOver: `Asked about member ${given.member_number} from another number`,
      };
    }
    return { found: true, plan: member.plan, until: member.until };
  },

  /** Lets a reply go, changes it, or keeps it back for a person. */
  "/reply-check": ({ reply }) => {
    const found = NEVER_SAID.find((words) => words.test(reply));
    return found
      ? { send: false, reason: "Promises something we can't" }
      : { send: true };
  },

  /** The same event may come twice: `id` tells. Answer first, work after. */
  "/events": ({ id, type, data }) => {
    if (type === "deal.won") {
      console.log(`${id}: ${data.contact?.name} bought ${data.deal.name}`);
    } else console.log(`${id}: ${type}`);
    return { ok: true };
  },
};

/** Whether it is Palaloe, and not long ago. See https://www.standardwebhooks.com */
function isFromPalaloe(headers, body) {
  const at = Number(headers["webhook-timestamp"]);
  if (!(Math.abs(Date.now() / 1000 - at) < 5 * 60)) return false;
  const secret = Buffer.from(SIGNING_KEY.replace(/^whsec_/, ""), "base64");
  const ours = createHmac("sha256", secret)
    .update(`${headers["webhook-id"]}.${at}.${body}`)
    .digest();
  const theirs = Buffer.from(
    String(headers["webhook-signature"]).replace(/^v1,/, ""),
    "base64"
  );
  return ours.length === theirs.length && timingSafeEqual(ours, theirs);
}

async function handle(request, response) {
  const answer = (status, data) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(data));
  };
  const route = request.method === "POST" && routes[request.url ?? ""];
  if (!route) return answer(404, { error: "Nothing here" });
  let body = "";
  for await (const part of request) {
    body += part;
    if (body.length > MAX_BODY) return answer(413, { error: "Too much" });
  }
  if (!isFromPalaloe(request.headers, body)) {
    return answer(401, { error: "The signature does not fit" });
  }
  answer(200, route(JSON.parse(body)));
}

createServer((request, response) => {
  // One that breaks off, or that is no JSON, is no reason to stop.
  handle(request, response).catch((error) => {
    console.error(error.message);
    if (!response.headersSent) response.writeHead(400);
    response.end();
  });
}).listen(Number(PORT), () => console.log(`Listening on ${PORT}`));
