import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  type TChecks,
  type TDetectorState,
  type TLinksFound,
} from "@palaloe/contracts";
import * as Detectors from "$modules/crm/detectors.service";
import { stubFetch } from "../stub-fetch";
import { addPerson, type as, signIn, useDatabase } from "./harness";

useDatabase();

let owner: ReturnType<typeof as>;
const { crm } = apiUrl;

beforeEach(async () => {
  Detectors.forget();
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});

const turn = (id: string, isOn: boolean, key?: string) =>
  owner<TDetectorState[]>("PUT", crm.detectorById(id), {
    isOn,
    ...(key ? { key } : {}),
  });
const lookAt = async (...links: string[]) =>
  (await owner<TLinksFound>("POST", crm.links, { links })).content;

/** Cloudflare keeps people out of `bad`; the others know what they are told. */
const lists = (bad: string[], more: (url: URL) => unknown = () => undefined) =>
  stubFetch(({ url }) => {
    const own = more(url);
    if (own !== undefined) return own;
    const name = url.searchParams.get("name") ?? "";
    if (url.host === "security.cloudflare-dns.com") {
      const isBad = [...bad, "malware.testcategory.com"].includes(name);
      return { Answer: [{ type: 1, data: isBad ? "0.0.0.0" : "93.184.0.1" }] };
    }
    if (url.host === "cloudflare-dns.com") {
      return { Answer: [{ type: 1, data: "93.184.0.1" }] };
    }
    throw new Error(`Nobody should ask ${url.host}`);
  });

describe("who else is asked about a link", () => {
  test("nobody, until the owner says so", async () => {
    const calls = stubFetch(() => {
      throw new Error("asked");
    });
    const { content } = await owner<TDetectorState[]>("GET", crm.detectors);
    expect(content.every(({ isOn }) => !isOn)).toBe(true);
    const checks = await owner<TChecks>("GET", crm.checks);
    expect(checks.content.asksAboutLinks).toBe(false);
    const found = await lookAt("https://kopisenja.com/", "https://bit.ly/3abc");
    expect(found).toEqual({
      "https://kopisenja.com/": { look: null },
      "https://bit.ly/3abc": {
        look: { verdict: "suspect", reason: "hidden", host: "bit.ly" },
      },
    });
    expect(calls).toHaveLength(0);
  });

  test("one on a list is marked with whose it is, and asked about once", async () => {
    const calls = lists(["quiet-looking.example"]);
    expect((await turn("cloudflare", true)).status).toBe(200);
    const checks = await owner<TChecks>("GET", crm.checks);
    expect(checks.content.asksAboutLinks).toBe(true);
    const bad = "https://quiet-looking.example/a?token=1#b";
    const before = calls.length;
    expect((await lookAt(bad))[bad]).toEqual({
      look: {
        verdict: "dangerous",
        reason: "listed",
        host: "quiet-looking.example",
        by: "cloudflare",
      },
    });
    const asked = calls.slice(before);
    // The name and nothing else of it.
    expect(asked.every(({ url }) => !url.href.includes("token"))).toBe(true);
    await lookAt(bad);
    expect(calls.length).toBe(before + asked.length);
  });

  test("a trap by its address and a real shop are told to nobody", async () => {
    const calls = lists([]);
    await turn("cloudflare", true);
    const before = calls.length;
    const trap = "https://tokopedia-hadiah.com/klaim";
    const found = await lookAt(trap, "https://www.tokopedia.com/kopi");
    expect(found[trap]?.look?.reason).toBe("posing");
    expect(calls.length).toBe(before);
  });

  test("a short link is followed, and what it leads to is looked at", async () => {
    lists([], (url) => {
      if (url.host !== "bit.ly") return undefined;
      const to =
        url.pathname === "/fine"
          ? "https://www.kopisenja.com/menu"
          : "https://files.example.com/undangan.apk";
      return new Response(null, { status: 301, headers: { location: to } });
    });
    await turn("short", true);
    expect(await lookAt("https://bit.ly/fine", "https://bit.ly/bad")).toEqual({
      "https://bit.ly/fine": { look: null, goesTo: "kopisenja.com" },
      "https://bit.ly/bad": {
        look: {
          verdict: "dangerous",
          reason: "program",
          host: "files.example.com",
        },
      },
    });
  });

  test("one that has had enough is left alone, and says so", async () => {
    let isTired = false;
    const calls = lists([], (url) =>
      url.host === "api.destroy.tools"
        ? isTired
          ? new Response(null, {
              status: 429,
              headers: { "retry-after": "60" },
            })
          : { threat: false }
        : undefined
    );
    await turn("phishdestroy", true);
    isTired = true;
    expect(await lookAt("https://a.example/")).toEqual({
      "https://a.example/": { look: null },
    });
    const before = calls.length;
    await lookAt("https://b.example/");
    expect(calls.length).toBe(before);
    const { content } = await owner<TDetectorState[]>("GET", crm.detectors);
    expect(content.find(({ id }) => id === "phishdestroy")?.problem).toBe(
      "It has had enough questions for now"
    );
  });

  test("a key is tried, kept, and never shown", async () => {
    const calls = lists([], (url) => {
      if (url.host !== "webrisk.googleapis.com") return undefined;
      if (url.searchParams.get("key") !== "good-key") {
        return Response.json(
          { error: { message: "API key not valid" } },
          { status: 400 }
        );
      }
      return url.searchParams.get("uri")?.includes("phish")
        ? { threat: { threatTypes: ["SOCIAL_ENGINEERING"] } }
        : {};
    });
    expect((await turn("webrisk", true)).status).toBe(400);
    expect((await turn("webrisk", true, "bad-key")).status).toBe(422);
    const { status, body } = await turn("webrisk", true, "good-key");
    expect(status).toBe(200);
    expect(JSON.stringify(body)).not.toContain("good-key");
    const link = "https://a-phish.example/";
    expect((await lookAt(link))[link]?.look).toMatchObject({
      reason: "phishing",
      by: "webrisk",
    });
    // Off and on again, it is still there.
    await turn("webrisk", false);
    const before = calls.length;
    await lookAt(link);
    expect(calls.length).toBe(before);
    expect((await turn("webrisk", true)).status).toBe(200);
  });

  test("the owner decides, and everyone in the inbox may ask", async () => {
    lists([]);
    await addPerson("AGENT", "sari@shop.test");
    const { call } = await signIn("sari@shop.test");
    const refused = await call("PUT", crm.detectorById("cloudflare"), {
      isOn: true,
    });
    expect(refused.status).toBe(403);
    const links = ["https://kopisenja.com/"];
    expect((await call("POST", crm.links, { links })).status).toBe(200);
  });
});
