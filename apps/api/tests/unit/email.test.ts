import { describe, expect, test } from "bun:test";
import {
  isAutomatic,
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
