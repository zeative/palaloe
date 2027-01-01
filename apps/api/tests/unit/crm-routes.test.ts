import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { apiUrl, FULL_ACCESS } from "@palaloe/contracts";
import * as CrmRealtime from "$modules/crm/realtime";
import { clearTickets, mintTicket } from "$modules/crm/realtime-ticket";
import { env } from "$pkg/config";
import { createApp } from "../../src/server";

/**
 * The routes through the real app. Every case is answered before the database
 * is needed.
 */
const app = createApp();
const webhook = apiUrl.crm.metaWebhook;

const sign = (body: string, secret = env.META_APP_SECRET as string) =>
  `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

describe("Meta webhook handshake", () => {
  test("echoes the challenge for our verify token", async () => {
    const res = await app.request(
      `${webhook}?hub.mode=subscribe&hub.verify_token=${env.META_WEBHOOK_VERIFY_TOKEN}&hub.challenge=12345`
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("12345");
  });

  test("refuses a wrong token", async () => {
    const res = await app.request(
      `${webhook}?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=12345`
    );
    expect(res.status).toBe(403);
  });
});

describe("Meta webhook delivery", () => {
  const post = (body: string, signature?: string) =>
    app.request(webhook, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(signature ? { "X-Hub-Signature-256": signature } : {}),
      },
      body,
    });

  test("an unsigned payload is refused", async () => {
    const res = await post(JSON.stringify({ object: "instagram", entry: [] }));
    expect(res.status).toBe(401);
  });

  test("a payload signed with another secret is refused", async () => {
    const body = JSON.stringify({ object: "instagram", entry: [] });
    const res = await post(body, sign(body, "someone-elses-secret"));
    expect(res.status).toBe(401);
  });

  test("a signature over different bytes is refused", async () => {
    const body = JSON.stringify({ object: "instagram", entry: [] });
    const res = await post(`${body} `, sign(body));
    expect(res.status).toBe(401);
  });

  test("a signed payload we do not handle is acknowledged", async () => {
    const body = JSON.stringify({ object: "page", entry: [] });
    const res = await post(body, sign(body));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("EVENT_RECEIVED");
  });

  test("signed bytes that are not JSON are a 400", async () => {
    const body = "{not json";
    const res = await post(body, sign(body));
    expect(res.status).toBe(400);
  });
});

describe("routes need a session", () => {
  for (const path of [
    apiUrl.team.list,
    apiUrl.auth.session,
    apiUrl.crm.conversations,
    apiUrl.crm.conversationCounts,
    apiUrl.crm.contacts,
    apiUrl.crm.snippets,
    apiUrl.crm.channels,
    apiUrl.crm.analyticsOverview,
    apiUrl.crm.messageMedia("01J00000000000000000000000"),
    apiUrl.crm.contactCustomer("01J00000000000000000000000"),
    apiUrl.crm.templates,
    apiUrl.crm.templateById("01J00000000000000000000000"),
    apiUrl.crm.broadcasts,
    apiUrl.crm.broadcastPreview,
    apiUrl.crm.broadcastById("01J00000000000000000000000"),
    apiUrl.crm.broadcastRecipients("01J00000000000000000000000"),
    apiUrl.crm.aiAgents,
    apiUrl.crm.aiAgentById("01J00000000000000000000000"),
    apiUrl.crm.aiConfig,
    apiUrl.crm.aiConfigTools,
    apiUrl.crm.aiProviders,
    apiUrl.crm.knowledge,
    apiUrl.crm.knowledgeById("01J00000000000000000000000"),
    apiUrl.crm.channelReplyGuardLogs("01J00000000000000000000000"),
  ]) {
    test(`GET ${path} needs a session`, async () => {
      const res = await app.request(path);
      expect(res.status).toBe(401);
    });
  }

  for (const path of [
    apiUrl.crm.uploads,
    apiUrl.crm.conversationRead("x"),
    apiUrl.crm.conversationDraft("x"),
    apiUrl.crm.messageCorrection("x", "y"),
    apiUrl.crm.templates,
    apiUrl.crm.templateHeaderUpload,
    apiUrl.crm.templatesSyncAll,
    apiUrl.crm.templateSubmit("x"),
    apiUrl.crm.templateSync("x"),
    apiUrl.crm.broadcasts,
    apiUrl.crm.broadcastPreviewImport,
    apiUrl.crm.broadcastStart("x"),
    apiUrl.crm.broadcastPause("x"),
    apiUrl.crm.broadcastCancel("x"),
    apiUrl.crm.aiAgents,
    apiUrl.crm.aiProviderTest,
    apiUrl.crm.knowledge,
    apiUrl.crm.knowledgeReindex("x"),
    apiUrl.crm.knowledgeReindexAll,
  ]) {
    test(`POST ${path} needs a session`, async () => {
      const res = await app.request(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      expect(res.status).toBe(401);
    });
  }

  for (const [method, path] of [
    ["PUT", apiUrl.crm.aiAgentById("x")],
    ["DELETE", apiUrl.crm.aiAgentById("x")],
    ["PUT", apiUrl.crm.aiConfig],
    ["PUT", apiUrl.crm.aiProviderById("openai")],
    ["DELETE", apiUrl.crm.aiProviderById("openai")],
    ["PUT", apiUrl.appearance.root],
    ["PUT", apiUrl.appearance.picture("preview")],
    ["DELETE", apiUrl.appearance.picture("preview")],
    ["PUT", apiUrl.crm.knowledgeById("x")],
    ["DELETE", apiUrl.crm.knowledgeById("x")],
    ["PATCH", apiUrl.crm.channelAgent("x")],
    ["PATCH", apiUrl.crm.channelAutomation("x")],
  ] as const) {
    test(`${method} ${path} needs a session`, async () => {
      const res = await app.request(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      expect(res.status).toBe(401);
    });
  }

  test("sending a message needs a session", async () => {
    const res = await app.request(apiUrl.crm.conversationMessages("x"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "hi" }),
    });
    expect(res.status).toBe(401);
  });
});

describe("CRM live inbox socket", () => {
  const socketUrl = (query = "") =>
    `http://localhost${apiUrl.site.realtime}${query}`;
  const upgradeRequest = (query = "") =>
    new Request(socketUrl(query), {
      headers: { Upgrade: "websocket", Connection: "Upgrade" },
    });
  const fakeServer = () => {
    const calls: unknown[] = [];
    return {
      calls,
      upgrade(_req: Request, options: { data: unknown }) {
        calls.push(options.data);
        return true;
      },
    };
  };
  const session = {
    sessionId: "01J00000000000000000000000",
    userId: "u1",
    access: FULL_ACCESS,
    channels: null,
    closed: [],
    sessionExpiresAt: Date.now() + 60_000,
  };

  test("GET /ws without a session is refused", async () => {
    const res = await app.request(apiUrl.site.realtime);
    expect(res.status).toBe(401);
  });

  test("only a WebSocket upgrade on /ws is taken out of Hono", async () => {
    expect(CrmRealtime.isUpgradeRequest(upgradeRequest())).toBe(true);
    expect(CrmRealtime.isUpgradeRequest(new Request(socketUrl()))).toBe(false);
    expect(
      CrmRealtime.isUpgradeRequest(
        new Request("http://localhost/crm/conversations", {
          headers: { Upgrade: "websocket" },
        })
      )
    ).toBe(false);
  });

  test("an upgrade without a ticket is refused", async () => {
    const server = fakeServer();
    const res = CrmRealtime.upgrade(upgradeRequest(), server);
    expect(res?.status).toBe(401);
    expect(server.calls).toHaveLength(0);
  });

  test("an upgrade with an unknown ticket is refused", async () => {
    const server = fakeServer();
    const res = CrmRealtime.upgrade(upgradeRequest("?ticket=forged"), server);
    expect(res?.status).toBe(401);
    expect(server.calls).toHaveLength(0);
  });

  test("a ticket opens one socket, carrying its session", async () => {
    clearTickets();
    const { ticket } = mintTicket(session);
    const server = fakeServer();
    const query = `?ticket=${encodeURIComponent(ticket)}`;
    expect(CrmRealtime.upgrade(upgradeRequest(query), server)).toBeUndefined();
    expect(server.calls).toEqual([session]);
    expect(CrmRealtime.upgrade(upgradeRequest(query), server)?.status).toBe(
      401
    );
  });

  test("publishing with no CRM open is a no-op", async () => {
    expect(CrmRealtime.openSockets()).toBe(0);
    expect(() =>
      CrmRealtime.publish("WHATSAPP", "message_status_update", {
        conversationId: "c",
        messageId: "m",
        deliveryStatus: "READ",
      })
    ).not.toThrow();
  });
});
