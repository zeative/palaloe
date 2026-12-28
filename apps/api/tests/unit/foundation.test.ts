import { describe, expect, test } from "bun:test";
import { signInSchema, updateProfileSchema } from "@palaloe/contracts";
import { Hono } from "hono";
import { fieldErrors } from "$lib/http";
import { nextId } from "$lib/id";
import { isReachable } from "$lib/reachable";
import { onShutdown, shutdown } from "$lib/shutdown";
import { addressOf, callerKey, createBucket } from "$lib/throttle";
import { newCode, sameCode } from "$modules/auth/setup";
import { envSchema } from "$pkg/config";

test("of two IDs made at once, the later one sorts later", () => {
  const made = Array.from({ length: 1_000 }, nextId);
  expect(made.toSorted()).toEqual(made);
  expect(new Set(made).size).toBe(made.length);
});

describe("throttling", () => {
  test("a burst is allowed, then one request per refill", () => {
    const take = createBucket(3, 3_000);
    expect([0, 0, 0].map(() => take("a", 1_000))).toEqual([0, 0, 0]);
    expect(take("a", 1_000)).toBe(1);
    // Someone else is not affected.
    expect(take("b", 1_000)).toBe(0);
    expect(take("a", 2_000)).toBe(0);
    expect(take("a", 2_000)).toBe(1);
  });

  test("an address is only read from the proxies we trust", async () => {
    const app = new Hono();
    app.get("/:hops", (c) => c.text(addressOf(c, Number(c.req.param("hops")))));
    const ask = async (hops: number) =>
      (
        await app.request(`/${hops}`, {
          headers: { "X-Forwarded-For": "6.6.6.6, 1.2.3.4, 10.0.0.1" },
        })
      ).text();
    // 6.6.6.6 is what the caller claimed.
    expect(await ask(0)).toBe("unknown");
    expect(await ask(1)).toBe("10.0.0.1");
    expect(await ask(2)).toBe("1.2.3.4");
  });

  test("a customer's whole range of IPv6 addresses is one caller", () => {
    expect(callerKey("1.2.3.4")).toBe("1.2.3.4");
    expect(callerKey("::ffff:1.2.3.4")).toBe("::ffff:1.2.3.4");
    const home = callerKey("2001:db8:1:2::1");
    expect(callerKey("2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd")).toBe(home);
    expect(callerKey("2001:db8:1:3::1")).not.toBe(home);
  });
});

describe("the environment", () => {
  const base = { DATABASE_URL: "postgres://u:p@localhost:5432/db" };
  const problems = (extra: Record<string, string>) => {
    const parsed = envSchema.safeParse({ ...base, ...extra });
    return parsed.success
      ? []
      : parsed.error.issues.map((issue) => issue.path.join("."));
  };

  test("a database is all it needs", () => {
    const parsed = envSchema.parse(base);
    expect(parsed.PORT).toBe(8000);
    expect(parsed.TRUST_PROXY_HOPS).toBe(0);
    expect(problems({ DATABASE_URL: "" })).toEqual(["DATABASE_URL"]);
  });

  test("an empty variable is an unset one", () => {
    expect(problems({ PORT: "", MAIL_HOST: "", S3_ENDPOINT: "" })).toEqual([]);
    expect(problems({ PORT: "http" })).toEqual(["PORT"]);
  });

  test("half a set of credentials names the missing half", () => {
    expect(problems({ MAIL_HOST: "smtp.test" })).toEqual(["MAIL_FROM"]);
    expect(problems({ STORE_API_URL: "https://store.test" })).toEqual([
      "STORE_API_KEY",
    ]);
    expect(problems({ OWNER_EMAIL: "ana@shop.test" })).toEqual([
      "OWNER_PASSWORD",
    ]);
  });

  test("a setup code is long enough by what it is compared with", () => {
    expect(problems({ SETUP_CODE: "" })).toEqual([]);
    expect(problems({ SETUP_CODE: "warung-2026" })).toEqual([]);
    expect(problems({ SETUP_CODE: "warung" })).toEqual(["SETUP_CODE"]);
    // Dashes and signs do not count, so this would let in anybody.
    expect(problems({ SETUP_CODE: "------------" })).toEqual(["SETUP_CODE"]);
  });
});

describe("requests", () => {
  test("a bad body says which field and why", () => {
    const parsed = signInSchema.safeParse({ email: "x", password: "y", z: 1 });
    expect(fieldErrors(parsed.error!)).toEqual([
      {
        field: "email",
        message: "Enter a valid email, like name@company.com",
      },
      { field: "z", message: "This field is not accepted" },
    ]);
    const list = signInSchema.safeParse([]);
    expect(fieldErrors(list.error!)[0]?.field).toBe("body");
  });

  test("a profile cannot carry a role", () => {
    expect(updateProfileSchema.safeParse({ role: "OWNER" }).success).toBe(
      false
    );
  });
});

describe("shutting down", () => {
  test("stops last to first, and one failure does not stop the rest", async () => {
    const stopped: string[] = [];
    onShutdown("database", () => stopped.push("database"));
    onShutdown("broken", () => {
      throw new Error("no");
    });
    onShutdown("http", async () => stopped.push("http"));
    await shutdown();
    expect(stopped).toEqual(["http", "database"]);
  });
});

describe("the setup code", () => {
  test("is 16 letters in groups of four, new each time", () => {
    const codes = Array.from({ length: 50 }, newCode);
    for (const code of codes) {
      expect(code).toMatch(/^([a-km-np-z2-9]{4}-){3}[a-km-np-z2-9]{4}$/);
    }
    expect(new Set(codes).size).toBe(50);
  });

  test("matches however it is typed, and nothing else", () => {
    expect(sameCode("ABCD efgh-ijkm2345", "abcd-efgh-ijkm-2345")).toBe(true);
    expect(sameCode("abcd-efgh-ijkm-2346", "abcd-efgh-ijkm-2345")).toBe(false);
    expect(sameCode("", "abcd-efgh-ijkm-2345")).toBe(false);
  });
});

describe("whether a platform can deliver here", () => {
  test.each([
    ["https://api.example.com", true],
    ["http://api.example.com", false],
    ["https://localhost:8000", false],
    ["https://192.168.1.20", false],
    ["https://172.20.0.2", false],
    ["https://172.example.com", true],
    [undefined, false],
  ])("%p: %p", (address, expected) => {
    expect(isReachable(address)).toBe(expected);
  });
});
