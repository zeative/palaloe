import { expect, test } from "bun:test";
import { fieldValueOf, numberIn } from "../src";

test.each([
  ["1.250.000", 1_250_000],
  ["1,250,000.50", 1_250_000.5],
  ["Rp 150.000", 150_000],
  ["12,5", 12.5],
  ["0.125", 0.125],
  ["-40", -40],
  ["about ten", null],
])("%s is %p", (text, number) => expect(numberIn(text)).toBe(number));

test("a value is kept the way its field has it, or not at all", () => {
  const of = (kind: Parameters<typeof fieldValueOf>[0]["kind"], raw: unknown) =>
    fieldValueOf({ kind, options: ["Red", "Blue"] }, raw);
  expect(of("text", "  hi ")).toBe("hi");
  expect(of("text", " ")).toBeNull();
  expect(of("date", "2026-12-30T10:00:00Z")).toBe("2026-12-30");
  expect(of("date", "30/12/2026")).toBeUndefined();
  expect(of("choice", "red")).toBe("Red");
  expect(of("choice", "Green")).toBeUndefined();
  expect(of("check", "Ya")).toBe(true);
  expect(of("check", false)).toBe(false);
  expect(of("number", "x")).toBeUndefined();
});
