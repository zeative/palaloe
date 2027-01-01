import { describe, expect, test } from "bun:test";
import {
  fillIn,
  momentValues,
  nextSlot,
  ownVariablesSchema,
  variableKey,
} from "@palaloe/contracts";

describe("what stands in braces", () => {
  const sari = { name: "Sari", company: "", "no rekening": "BCA 123" };

  test("is filled in, whatever it is called by", () => {
    expect(fillIn("Halo {name}!", sari)).toBe("Halo Sari!");
    expect(fillIn("Halo { Nama }!", sari)).toBe("Halo Sari!");
    expect(fillIn("Ke {No Rekening} ya", sari)).toBe("Ke BCA 123 ya");
    expect(variableKey("Nama lengkap")).toBe("full_name");
  });

  test("leaves no gap where there is nothing, or says what it was told to", () => {
    const nobody = { name: null };
    expect(fillIn("Hi {name}, welcome!", nobody)).toBe("Hi, welcome!");
    expect(fillIn("Halo {name}!", { name: " " })).toBe("Halo!");
    expect(fillIn("{name}, apa kabar?", nobody)).toBe("apa kabar?");
    expect(fillIn("Halo {name|Kak}!", nobody)).toBe("Halo Kak!");
    expect(fillIn("Halo {name|Kak}!", sari)).toBe("Halo Sari!");
  });

  test("stays when nobody knows it, for whoever sends it", () => {
    const text = "Ongkirnya {ongkir}, sampai {tanggal kirim}";
    expect(fillIn(text, sari)).toBe(text);
    expect(text.slice(...Object.values(nextSlot(text) ?? {}))).toBe("{ongkir}");
    const first = nextSlot(text);
    expect(nextSlot(text, first?.end)?.start).toBe(27);
    expect(nextSlot("Tidak ada")).toBeNull();
  });

  test("is nothing of a template's, nor of a customer's own name", () => {
    expect(fillIn("Hi {{name}}", sari)).toBe("Hi {{name}}");
    expect(fillIn("  as it was  ", sari)).toBe("  as it was  ");
    const sly = { name: "{no rekening}", "no rekening": "BCA 123" };
    expect(fillIn("Halo {name}", sly)).toBe("Halo {no rekening}");
  });
});

test("today is said as the shop says it", () => {
  const at = new Date("2027-01-01T10:05:00Z");
  expect(momentValues(at, "Asia/Jakarta", "id")).toEqual({
    greeting: "Selamat sore",
    date: "1 Januari 2027",
    day: "Jumat",
    time: "17.05",
  });
  expect(momentValues(at, "Asia/Jakarta", "en")).toMatchObject({
    greeting: "Good afternoon",
    day: "Friday",
  });
  const midnight = new Date("2026-12-31T17:10:00Z");
  expect(momentValues(midnight, "Asia/Jakarta", "id").greeting).toBe(
    "Selamat pagi"
  );
});

test("the shop's own are told apart, from each other and from ours", () => {
  const read = (...names: string[]) =>
    ownVariablesSchema.safeParse({
      variables: names.map((name) => ({ name, text: "x" })),
    }).success;
  expect(read("Rekening", "Alamat toko")).toBe(true);
  expect(read("Rekening", "rekening")).toBe(false);
  expect(read("Nama")).toBe(false);
  expect(read("a}b")).toBe(false);
});
