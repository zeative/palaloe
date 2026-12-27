import { beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  type TCrmConversation,
  type TMalwareCheck,
  type TPage,
  type TScan,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import { prisma } from "$pkg/prisma";
import { stubFetch, type TCall } from "../stub-fetch";
import {
  addPerson,
  app,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

useDatabase();

const { crm } = apiUrl;
let call: Awaited<ReturnType<typeof signIn>>["call"];
let token: string;

beforeEach(async () => {
  await addPerson("OWNER", "budi@shop.test");
  ({ call, token } = await signIn("budi@shop.test"));
});

const PDF = "%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n";
const PROGRAM = Buffer.concat([Buffer.from("MZ\x90"), Buffer.alloc(200)]);

/** WhatsApp, with one file at it. */
const holding = (file: string | Uint8Array<ArrayBuffer>, size?: number) =>
  stubFetch(({ url }) => {
    if (url.host === "lookaside.fbsbx.com") return new Response(file);
    return {
      url: "https://lookaside.fbsbx.com/file",
      mime_type: "application/pdf",
      ...(size ? { file_size: size } : {}),
    };
  });
const downloads = (calls: TCall[]) =>
  calls.filter(({ url }) => url.host === "lookaside.fbsbx.com").length;

const send = (filename: string) =>
  receiveWhatsapp({
    from: "6281234567890",
    message: {
      type: "document",
      document: { id: "media-1", mime_type: "application/pdf", filename },
    },
  });
async function received() {
  const { content } = await call<TPage<TCrmConversation>>(
    "GET",
    crm.conversations
  );
  const chat = await call<TCrmConversation>(
    "GET",
    crm.conversationById(content.entries[0]!.id)
  );
  return chat.content.messages.at(-1)!;
}
const look = async (id: string) =>
  (await call<TScan>("POST", crm.messageScan(id))).content;
const open = (id: string) =>
  app.request(crm.messageMedia(id), {
    headers: { Authorization: `Bearer ${token}` },
  });

describe("a file a customer sent", () => {
  test("is looked at as it comes in, and kept from the team when dangerous", async () => {
    const calls = holding(PROGRAM);
    await send("Undangan Pernikahan.pdf");
    const { id } = await received();
    expect(await look(id)).toEqual({ verdict: "dangerous", reason: "posing" });
    expect((await received()).scan?.verdict).toBe("dangerous");

    const answer = await open(id);
    expect(answer.status).toBe(403);
    expect(await answer.text()).toContain("This file is blocked");
    // It was fetched to be looked at, and never again.
    expect(downloads(calls)).toBe(1);
  });

  test("opens as ever when it is fine", async () => {
    holding(PDF);
    await send("Bukti transfer.pdf");
    const { id } = await received();
    const answer = await open(id);
    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe(PDF);
    expect((await received()).scan).toEqual({ verdict: "clean" });
  });

  test("is looked at before it opens, if it came before there was a look", async () => {
    holding(PROGRAM);
    await send("Resi.pdf");
    const { id } = await received();
    await look(id);
    await prisma.$executeRaw`UPDATE "CrmMessage" SET "scan" = NULL`;
    expect((await open(id)).status).toBe(403);
  });

  test("does not open when it could not be looked at", async () => {
    stubFetch(({ url }) =>
      url.host === "lookaside.fbsbx.com"
        ? new Response(
            new ReadableStream({
              start: (stream) => stream.error(new Error("cut off")),
            })
          )
        : { url: "https://lookaside.fbsbx.com/file" }
    );
    await send("Resi.pdf");
    const { id } = await received();
    expect((await open(id)).status).toBe(422);
    expect((await received()).scan).toBeNull();
  });

  test("asks first when it is too large to look into", async () => {
    holding(PDF.padEnd(100_000), 90 * 1024 * 1024);
    await send("Katalog.pdf");
    const { id } = await received();
    expect(await look(id)).toEqual({ verdict: "suspect", reason: "large" });
    // Whoever says so still gets it.
    expect((await open(id)).status).toBe(200);
  });

  test("opens as it is once the check is off, and is looked at again after", async () => {
    holding(PROGRAM);
    await send("Resi.pdf");
    const { id } = await received();
    await look(id);
    const { content } = await call<TMalwareCheck>("GET", crm.malware);
    expect(content.isOn).toBe(true);

    await call("PUT", crm.malware, { isOn: false });
    expect((await received()).scan).toBeNull();
    expect((await open(id)).status).toBe(200);
    expect(await look(id)).toEqual({ verdict: "clean" });
    expect((await received()).scan).toBeNull();

    await call("PUT", crm.malware, { isOn: true });
    expect((await open(id)).status).toBe(403);
  });

  test("only who may change the app turns the check off", async () => {
    await addPerson("AGENT", "sari@shop.test");
    const agent = await signIn("sari@shop.test");
    const { status } = await agent.call("PUT", crm.malware, { isOn: false });
    expect(status).toBe(403);
  });

  test("a photo is only shown, so nothing waits for it", async () => {
    const calls = holding("photo");
    await receiveWhatsapp({
      from: "6281234567890",
      message: { type: "image", image: { id: "m", mime_type: "image/jpeg" } },
    });
    const { id, scan } = await received();
    expect(scan).toBeNull();
    expect((await call("POST", crm.messageScan(id))).status).toBe(404);
    expect(downloads(calls)).toBe(0);
    expect((await open(id)).status).toBe(200);
  });

  test("from Instagram goes through us as well", async () => {
    await Connections.keep("instagram:4001", {
      keys: {
        accountId: "4001",
        accessToken: "token",
        username: "kopisenja",
        appSecret: "secret",
      },
      name: "@kopisenja",
    });
    await Connections.apply();
    holding(PROGRAM);
    const body = JSON.stringify({
      object: "instagram",
      entry: [
        {
          id: "4001",
          messaging: [
            {
              sender: { id: "9001" },
              recipient: { id: "4001" },
              timestamp: Date.now(),
              message: {
                mid: "mid.1",
                attachments: [
                  {
                    type: "file",
                    payload: { url: "https://lookaside.fbsbx.com/file" },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const signature = createHmac("sha256", "secret").update(body).digest("hex");
    await app.request(crm.metaWebhook, {
      method: "POST",
      headers: { "X-Hub-Signature-256": `sha256=${signature}` },
      body,
    });
    const { id, mediaUrl } = await received();
    expect(mediaUrl).toBe(crm.messageMedia(id));
    expect(await look(id)).toEqual({ verdict: "dangerous", reason: "program" });
    expect((await open(id)).status).toBe(403);
  });
});
