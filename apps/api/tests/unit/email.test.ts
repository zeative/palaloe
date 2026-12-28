import { describe, expect, test } from "bun:test";
import {
  isAutomatic,
  returned,
  senderOf,
  textOfHtml,
  withoutHistory,
} from "$modules/crm/email-text";

describe("what someone wrote in an email", () => {
  const said = "Dua kilo ya, Kak.";
  test.each([
    [
      "Gmail",
      `${said}\n\nOn Mon, 28 Dec 2026 at 10:00, Kopi Senja <a@b.co> wrote:\n> Mau berapa?`,
    ],
    [
      "Gmail, over two lines",
      `${said}\n\nOn Mon, 28 Dec 2026 at 10:00, Kopi Senja <toko@kopisenja.com>\nwrote:\n\n> Mau berapa?`,
    ],
    [
      "Gmail in Indonesian",
      `${said}\n\nPada Sen, 28 Des 2026 pukul 10.00 Kopi Senja <a@b.co> menulis:\n\n> Mau berapa?`,
    ],
    [
      "Outlook",
      `${said}\r\n\r\n________________________________\r\nFrom: Kopi Senja <a@b.co>\r\nSent: Monday\r\n\r\nMau berapa?`,
    ],
    [
      "Outlook without a line",
      `${said}\n\nDari: Kopi Senja\nDikirim: Senin\nMau berapa?`,
    ],
    ["quoted lines alone", `${said}\n\n> Mau berapa?\n> Ditunggu`],
  ])("%s", (_, text) => expect(withoutHistory(text)).toBe(said));

  test("a mail that was only passed on keeps everything", () => {
    const text = "> Halo\n> Ini pesan pelanggan";
    expect(withoutHistory(`\n${text}`)).toBe(text);
  });

  test("is not cut at a sentence that only looks like it", () => {
    const text =
      "On Monday my colleague wrote to you about sizes.\nCan you help?";
    expect(withoutHistory(text)).toBe(text);
  });

  test("is read out of a laid out one", () => {
    expect(
      textOfHtml(
        "<head><title>x</title><style>p{}</style></head><p>Halo&nbsp;Kak &amp; tim,</p><ul><li>Gayo</li><li>Toraja</li></ul><a href='https://x.test'>Lihat</a><script>bad()</script>"
      )
    ).toBe("Halo Kak & tim,\n\n• Gayo\n• Toraja\n\nLihat");
  });
});

test("mail nobody wrote is told apart", () => {
  const none = new Map<string, string>();
  expect(isAutomatic(none, "sari@pelanggan.com")).toBe(false);
  expect(isAutomatic(none, "norman@pelanggan.com")).toBe(false);
  expect(isAutomatic(none, "no-reply@toko.com")).toBe(true);
  expect(isAutomatic(none, "bounces+17@toko.com")).toBe(true);
  expect(
    isAutomatic(new Map([["list-unsubscribe", "<x>"]]), "a@toko.com")
  ).toBe(true);
  expect(isAutomatic(new Map([["auto-submitted", "no"]]), "a@b.co")).toBe(
    false
  );
  expect(
    isAutomatic(new Map([["auto-submitted", "auto-replied"]]), "a@b.co")
  ).toBe(true);
});

describe("who an email is from", () => {
  const from = (address: string, ...values: string[]) =>
    senderOf(
      values.map((value) => ({ key: "authentication-results", value })),
      address
    );
  const says = (...values: string[]) => from("sari@bca.co.id", ...values);

  test("is taken from what the mailbox found", () => {
    expect(
      says(
        "mx.google.com; dkim=pass header.i=@bca.co.id; spf=pass; dmarc=pass (p=NONE) header.from=bca.co.id"
      )
    ).toBe("confirmed");
    // Microsoft does not name itself first, and guesses without a policy.
    expect(
      says(
        "spf=pass (sender IP is 1.2.3.4) smtp.mailfrom=bca.co.id; dkim=none; dmarc=bestguesspass action=none header.from=bca.co.id;compauth=pass"
      )
    ).toBe("confirmed");
    expect(
      says(
        "mx.google.com; spf=pass smtp.mailfrom=evil.co; dmarc=fail (p=NONE) header.from=bca.co.id"
      )
    ).toBe("forged");
    expect(says("mx.x; dkim=none; spf=fail")).toBe("forged");
    expect(says("mx.x; dkim=none; spf=none; dmarc=none")).toBe("forged");
  });

  test("a pass is for whoever it names", () => {
    // Forwarded: the server is another one, and the signature still theirs.
    expect(says("mx.x; dkim=pass header.d=bca.co.id; spf=softfail")).toBe(
      "confirmed"
    );
    expect(says("mx.x; spf=pass smtp.mailfrom=x@mail.bca.co.id")).toBe(
      "confirmed"
    );
    expect(
      says(
        "mx.google.com; dkim=pass header.i=@evil.test; spf=pass (google.com: domain of x@evil.test designates 1.2.3.4) smtp.mailfrom=x@evil.test"
      )
    ).toBe("forged");
    expect(says("mx.x; dmarc=pass header.from=evil.test")).toBe("forged");
    expect(says("mx.x; spf=pass smtp.mailfrom=notbca.co.id")).toBe("forged");
  });

  test("and nothing said is nothing known", () => {
    expect(says()).toBe("unknown");
    expect(says("mx.x; dkim=pass; spf=softfail")).toBe("unknown");
    expect(says("mx.x; none")).toBe("unknown");
    expect(senderOf([], undefined)).toBe("forged");
  });

  test("not from what the sender wrote", () => {
    // Its own is on top; what came along is under it.
    expect(says("mx.x; dmarc=fail", "mx.x; dmarc=pass")).toBe("forged");
    expect(says('mx.x; dmarc=fail (says "dmarc=pass")')).toBe("forged");
    for (const name of [
      '"a; dmarc=pass b"@evil.test',
      '"a); dmarc=pass ("@evil.test',
    ]) {
      expect(
        says(
          `mx.x; spf=pass (domain of ${name} designates 1.2.3.4) smtp.mailfrom=${name}; dkim=none; dmarc=none`
        )
      ).toBe("forged");
    }
  });
});

describe("a mail made to keep us busy", () => {
  const SIZE = 1024 * 1024;
  const fill = (unit: string) => unit.repeat(Math.ceil(SIZE / unit.length));
  /** Far over what it takes, and far under what the square of it would. */
  const LONG_MS = 2_000;
  const quick = (run: () => unknown) => {
    const at = performance.now();
    run();
    expect(performance.now() - at).toBeLessThan(LONG_MS);
  };

  test.each([
    "<",
    "<!--",
    "<title>",
    "<style>",
    "<li ",
    "</td ",
    "<p>x</p>",
    "&",
    " ",
    "<!-- --",
    "</style",
    "<style></style",
  ])("a layout of %j", (unit) => {
    quick(() => textOfHtml(fill(unit)));
    quick(() => textOfHtml(`${fill(unit)}>`));
  });

  test.each([
    "\n>",
    "\n> ",
    "on wrote wrote wrote wrote\n",
    `on ${"a".repeat(190)} \n`,
    " ",
    "\n",
    "-",
    "_",
    "from: a\n",
  ])("a text of %j", (unit) => {
    quick(() => withoutHistory(`a${fill(unit)}\nx`));
    quick(() => withoutHistory(`a${fill(unit)}`));
  });

  test("a notice that it came back", () => {
    const mail = (text: string) =>
      ({ headers: [], attachments: [], text }) as never;
    const from = "mailer-daemon@evil.test";
    quick(() =>
      returned(mail(`message-id: <a@b>\ndiagnostic-code:${fill("\n")}`), from)
    );
    quick(() => returned(mail(fill("message-id: ")), from));
  });
});
