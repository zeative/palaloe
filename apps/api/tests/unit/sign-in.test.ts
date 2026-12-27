import { describe, expect, test } from "bun:test";
import { deviceOf } from "$lib/device";
import { createTickets } from "$lib/tickets";
import { codeAt, linkOf, stepAt, stepOf, toBase32 } from "$lib/totp";

describe("codes from an app", () => {
  // RFC 6238, appendix B, for SHA-1. Its codes have eight digits, ours the last six.
  const secret = Buffer.from("12345678901234567890");
  test.each([
    [59, "287082"],
    [1_111_111_109, "081804"],
    [1_111_111_111, "050471"],
    [1_234_567_890, "005924"],
    [2_000_000_000, "279037"],
    [20_000_000_000, "353130"],
  ])("at %d seconds it is %s", (seconds, code) => {
    expect(codeAt(secret, stepAt(seconds * 1000))).toBe(code);
  });

  test("count half a minute early and late, and no longer", () => {
    const now = 1_800_000_000_000;
    const step = stepAt(now);
    for (const near of [-1, 0, 1]) {
      expect(stepOf(secret, codeAt(secret, step + near), now)).toBe(
        step + near
      );
    }
    for (const far of [-2, 2]) {
      expect(stepOf(secret, codeAt(secret, step + far), now)).toBeNull();
    }
    expect(stepOf(secret, "", now)).toBeNull();
  });

  test("are set up by a link every app reads", () => {
    // RFC 4648's own examples.
    expect(toBase32(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
    expect(toBase32(Buffer.from("f"))).toBe("MY");
    const link = new URL(linkOf("MZXW6", "Senja: Toko", "rina@senja.id"));
    expect(link.protocol).toBe("otpauth:");
    expect(link.searchParams.get("issuer")).toBe("Senja  Toko");
    expect(decodeURIComponent(link.pathname)).toEndWith(":rina@senja.id");
  });
});

test("a ticket works once, and not for long", () => {
  const tickets = createTickets<string>(1_000, 2);
  const ticket = tickets.mint("a", 0);
  expect(tickets.look(ticket, 999)).toBe("a");
  expect(tickets.redeem(ticket, 999)).toBe("a");
  expect(tickets.redeem(ticket, 999)).toBeNull();
  expect(tickets.look(tickets.mint("b", 0), 1_000)).toBeNull();
  const oldest = tickets.mint("c", 5_000);
  tickets.mint("d", 5_000);
  tickets.mint("e", 5_000);
  expect(tickets.look(oldest, 5_000)).toBeNull();
});

test.each([
  [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
    "Chrome on Windows",
    false,
  ],
  [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
    "Edge on Windows",
    false,
  ],
  [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
    "Safari on iPhone",
    true,
  ],
  [
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
    "Chrome on Android",
    true,
  ],
  [
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0",
    "Firefox on Mac",
    false,
  ],
  ["curl/8.7.1", null, false],
  [undefined, null, false],
] as const)("%p is a device by name", (userAgent, name, isPhone) => {
  expect(deviceOf(userAgent)).toEqual({ name, isPhone });
});
