import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { apiUrl, type TConnections, type TDomain } from "@palaloe/contracts";
import * as Domain from "$modules/domain/service";
import { apiAddress, setFound, webAddress } from "$pkg/address";
import { env } from "$pkg/config";
import { prisma } from "$pkg/prisma";
import { stubFetch } from "../stub-fetch";
import { addPerson, app, type as, signIn, useDatabase } from "./harness";

/** Where the install is reached: found out by itself, or a name of one's own. */

useDatabase();

const HOST = "inbox.kopisenja.com";
let owner: ReturnType<typeof as>;
const settings = env as {
  WEB_URL?: string;
  API_PUBLIC_URL?: string;
  PROXY_HOST?: string;
};
const asBefore = { ...settings };

beforeEach(async () => {
  await Domain.load();
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});
afterEach(async () => {
  Object.assign(settings, {
    WEB_URL: asBefore.WEB_URL,
    API_PUBLIC_URL: asBefore.API_PUBLIC_URL,
    PROXY_HOST: asBefore.PROXY_HOST,
  });
  await prisma.domain.deleteMany();
  await Domain.load();
});

/** As it is after a restart. */
const have = async (readyAt: Date | null) => {
  await prisma.domain.create({
    data: { id: "own", host: HOST, serverIp: "203.0.113.7", readyAt },
  });
  await Domain.load();
  Domain.stopWatching();
};
const ask = (path: string, headers = {}) =>
  app.request(`${apiUrl.domain.root}${path}`, { headers });

describe("a domain of one's own", () => {
  test("wins over the server's settings, but not before it works", async () => {
    expect(webAddress()).toBe("https://inbox.test");
    await have(null);
    expect(webAddress()).toBe("https://inbox.test");
    const { content } = await owner<TDomain>("GET", apiUrl.domain.root);
    expect(content).toMatchObject({
      host: HOST,
      state: "record",
      record: { value: "203.0.113.7" },
    });
    await prisma.domain.deleteMany();
    await have(new Date());
    expect([webAddress(), apiAddress()]).toEqual([
      `https://${HOST}`,
      `https://${HOST}`,
    ]);
    const { content: connections } = await owner<TConnections>(
      "GET",
      apiUrl.connections.root
    );
    expect(connections.metaWebhook.url).toBe(
      `https://${HOST}/crm/webhooks/meta`
    );
  });

  test("is the only name a certificate is made for", async () => {
    expect((await ask(`/ask?domain=${HOST}`)).status).toBe(403);
    await have(null);
    expect((await ask(`/ask?domain=${HOST}`)).status).toBe(200);
    expect((await ask("/ask?domain=evil.example.com")).status).toBe(403);
  });

  test("is left for HTTPS, while the server's number stays open", async () => {
    const plain = (host: string, extra = {}) =>
      ask("/plain", {
        "X-Forwarded-Host": host,
        "X-Forwarded-Uri": "/inbox?chat=1",
        ...extra,
      });
    await have(null);
    expect((await plain(HOST)).status).toBe(204);
    await prisma.domain.deleteMany();
    await have(new Date());
    const sent = await plain(HOST);
    expect(sent.status).toBe(308);
    expect(sent.headers.get("location")).toBe(`https://${HOST}/inbox?chat=1`);
    expect((await plain("203.0.113.7")).status).toBe(204);
    // It was HTTPS already where they came in.
    expect((await plain(HOST, { "X-Outer-Proto": "https" })).status).toBe(204);
  });

  test("is proven by an answer only this install can give", async () => {
    const say = async (nonce: string) =>
      (await app.request(`${apiUrl.crm.hello}?nonce=${nonce}`)).text();
    expect(await say("one")).toBe(Domain.hello("one"));
    expect(await say("one")).not.toBe(await say("two"));
  });

  test("is the owner's to set, where the ports are ours", async () => {
    settings.PROXY_HOST = "proxy";
    await addPerson("ADMIN", "dimas@shop.test");
    const { call } = await signIn("dimas@shop.test");
    expect((await call("GET", apiUrl.domain.root)).status).toBe(403);
    expect((await call("PUT", apiUrl.domain.root, { host: HOST })).status).toBe(
      403
    );
    const { status } = await owner("PUT", apiUrl.domain.root, {
      host: "localhost",
    });
    expect(status).toBe(400);
    settings.PROXY_HOST = undefined;
    const refused = await owner("PUT", apiUrl.domain.root, { host: HOST });
    expect(refused.status).toBe(409);
  });

  test("taken out, everything is back as it was", async () => {
    await have(new Date());
    const { content } = await owner<TDomain>("DELETE", apiUrl.domain.root);
    expect(content).toMatchObject({ state: "none", host: null });
    expect(webAddress()).toBe("https://inbox.test");
    stubFetch(() => ({}));
  });
});

describe("the address it is opened at", () => {
  beforeEach(() => {
    settings.WEB_URL = undefined;
    settings.API_PUBLIC_URL = undefined;
  });
  const AT = "https://crm.kopisenja.com";
  const open = (origin: string, extra: object = {}) =>
    owner<TDomain>("PUT", apiUrl.domain.found, {
      origin,
      nonce: "n",
      answer: Domain.hello("n"),
      ...extra,
    });

  test("is known from then on, also after a restart", async () => {
    expect([webAddress(), apiAddress()]).toEqual([null, null]);
    const { content } = await open(AT);
    expect(content).toMatchObject({
      address: AT,
      from: "found",
      isReached: true,
      state: "none",
    });
    setFound(null);
    await Domain.load();
    expect([webAddress(), apiAddress()]).toEqual([AT, AT]);
  });

  test("takes no messages when only the pages are there", async () => {
    const { content } = await open(AT, { answer: "<!DOCTYPE html>" });
    expect(content).toMatchObject({ address: AT, isReached: false });
    expect(apiAddress()).toBeNull();
    // Put right where it runs, it is noticed the next time.
    expect((await open(AT)).content).toMatchObject({ isReached: true });
  });

  test("moves only when the one before is gone, or on request", async () => {
    await open(AT);
    // Nothing answers there, so the new one it is.
    expect((await open(`https://${HOST}`)).content.address).toBe(
      `https://${HOST}`
    );
    // One that takes no messages is no improvement.
    const { content } = await open(AT, { answer: "" });
    expect(content.address).toBe(`https://${HOST}`);
    expect((await open(AT, { isChosen: true })).content.address).toBe(AT);
  });

  test("gives way to the server's settings and to a name set here", async () => {
    await open(AT);
    settings.WEB_URL = "https://inbox.test";
    expect(webAddress()).toBe("https://inbox.test");
    await have(new Date());
    expect([webAddress(), apiAddress()]).toEqual([
      `https://${HOST}`,
      `https://${HOST}`,
    ]);
  });

  test("is not one that only works at home, or from someone else", async () => {
    expect((await open("https://localhost:8443")).status).toBe(422);
    expect((await open("https://192.168.1.4")).status).toBe(422);
    expect((await open("http://crm.kopisenja.com")).status).toBe(400);
    await addPerson("ADMIN", "dimas@shop.test");
    const { call } = await signIn("dimas@shop.test");
    const body = { origin: AT, nonce: "n", answer: "" };
    expect((await call("PUT", apiUrl.domain.found, body)).status).toBe(403);
  });
});
