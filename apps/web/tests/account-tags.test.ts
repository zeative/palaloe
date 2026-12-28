import { describe, expect, test } from "bun:test";
import {
  accountAddress,
  accountTags,
  besideLogo,
} from "../src/utils/account-tags";

const account = (
  id: string,
  name: string,
  more: Partial<Parameters<typeof accountTags>[0][number]> = {},
) => ({
  id,
  name,
  type: "WHATSAPP",
  sample: false,
  label: null,
  colour: null,
  createdAt: `2026-12-0${id}`,
  ...more,
});

describe("the tags of accounts", () => {
  test("one on its own needs none, nor does the sample shop's", () => {
    const tags = accountTags([
      account("1", "Kopi Senja"),
      account("2", "@senja", { type: "INSTAGRAM" }),
      account("3", "Sample", { sample: true }),
    ]);
    expect(tags.size).toBe(0);
  });

  test("two of a kind are never the same, in letters or in colour", () => {
    const tags = accountTags([
      account("1", "Kopi Senja"),
      account("2", "Kedai Sore"),
      account("3", "Kopi Senja Bandung"),
      account("4", "WhatsApp +62 812-3456-7890"),
    ]);
    const all = [...tags.values()];
    expect(all.map(({ text }) => text)).toEqual(["KS", "KS2", "KSB", "90"]);
    expect(new Set(all.map(({ colour }) => colour)).size).toBe(4);
  });

  test("what was chosen stands, and a new account changes nobody else's", () => {
    const before = [
      account("1", "Dago"),
      account("2", "Riau", { label: "KS", colour: "pink" }),
    ];
    const tags = accountTags(before);
    expect(tags.get("2")).toEqual({ text: "KS", colour: "pink" });
    expect(tags.get("1")?.colour).not.toBe("pink");
    const after = accountTags([account("3", "Kopi Susu"), ...before]);
    expect(after.get("1")).toEqual(tags.get("1"));
    expect(after.get("3")?.text).toBe("KS2");
  });
});

test("beside a logo, a name stands as it is and a number without the rest", () => {
  expect(besideLogo("Kopi Senja")).toBe("Kopi Senja");
  expect(besideLogo("WhatsApp +62 812-3456")).toBe("+62 812-3456");
  expect(besideLogo("WhatsApp Shop")).toBe("WhatsApp Shop");
});

test("an account goes by what customers know it by", () => {
  const known = (more: Partial<Parameters<typeof accountAddress>[0]>) =>
    accountAddress({
      type: "WHATSAPP",
      name: "Kopi Senja",
      phone: null,
      instagramUsername: null,
      externalChannelId: "4001",
      ...more,
    });
  expect(known({ phone: "6281234567890" })).toBe("+62 812-3456-7890");
  expect(known({ type: "INSTAGRAM", instagramUsername: "kopi.senja" })).toBe(
    "@kopi.senja",
  );
  expect(known({ type: "EMAIL", externalChannelId: "halo@kopi.test" })).toBe(
    "halo@kopi.test",
  );
  expect(known({ type: "TIKTOK", name: "@kopi" })).toBe("@kopi");
  // A shop has a name, and so has a number that Meta gave none.
  expect(known({ type: "SHOPEE" })).toBe("Kopi Senja");
  expect(known({ name: "WhatsApp +62 812-3456" })).toBe("+62 812-3456");
});
