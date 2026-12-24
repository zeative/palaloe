import { describe, expect, test } from "bun:test";
import { formatWhatsappNumber, normalizeWhatsappNumber } from "../src";

describe("WhatsApp numbers", () => {
  test("a local number gets the default country", () => {
    expect(normalizeWhatsappNumber("0812-3456-7890")).toBe("6281234567890");
  });

  test("an international one is kept, however it is written", () => {
    for (const typed of [
      "+84 91 234 5678",
      "0084 91 234 5678",
      "84912345678",
      "84 (91) 234-5678",
    ]) {
      expect(normalizeWhatsappNumber(typed)).toBe("84912345678");
    }
  });

  test("numbers are shown with their country", () => {
    expect(formatWhatsappNumber("6281234567890")).toBe("+62 812-3456-7890");
    expect(formatWhatsappNumber("84912345678")).toBe("+84912345678");
    expect(formatWhatsappNumber("not a number")).toBe("not a number");
  });
});
