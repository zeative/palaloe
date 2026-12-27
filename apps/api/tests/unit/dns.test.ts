import { describe, expect, test } from "bun:test";
import { domainSchema } from "@palaloe/contracts";
import { isCloudflare, isPublic } from "$lib/dns";

const host = (value: string) => domainSchema.safeParse({ host: value });

describe("a domain as people write it", () => {
  test("is taken for what it means", () => {
    for (const value of [
      "inbox.kopisenja.co.id",
      " https://Inbox.KopiSenja.co.id/login?a=1 ",
      "inbox.kopisenja.co.id.",
      "http://inbox.kopisenja.co.id:3002",
    ]) {
      expect(host(value).data?.host).toBe("inbox.kopisenja.co.id");
    }
  });

  test("is refused when nobody outside could open it", () => {
    for (const value of [
      "",
      "localhost",
      "server.local",
      "203.0.113.7",
      "-x.com",
      "kopi senja.com",
    ]) {
      expect(host(value).success).toBe(false);
    }
  });
});

test("addresses are told apart", () => {
  expect(isCloudflare("104.21.31.131")).toBe(true);
  expect(isCloudflare("203.0.113.7")).toBe(false);
  expect(
    ["10.0.0.4", "192.168.1.2", "172.20.0.1", "::1"].map(isPublic)
  ).toEqual([false, false, false, false]);
  expect(isPublic("172.64.0.1")).toBe(true);
});
