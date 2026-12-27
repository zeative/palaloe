import { expect, test } from "bun:test";
import { hasWord, ruleFor } from "$modules/crm/comments.service";

test("a word counts as a word, whatever is around it", () => {
  expect(hasWord("Harga berapa kak?", "harga")).toBe(true);
  expect(hasWord("HARGA!!", "harga")).toBe(true);
  expect(hasWord("kepada siapa", "ada")).toBe(false);
  expect(hasWord("mau order dong", "mau order")).toBe(true);
  expect(hasWord("keren🔥🔥", "🔥")).toBe(true);
  expect(hasWord("1.5 kg?", "1.5")).toBe(true);
  expect(hasWord("125 kg", "1.5")).toBe(false);
});

test("the rule that says most about a comment wins", () => {
  const rule = (id: string, postId: string | null, words: string[]) => ({
    id,
    postId,
    words,
  });
  const rules = [
    rule("any", null, []),
    rule("price", null, ["harga"]),
    rule("post", "7", []),
    rule("both", "7", ["harga"]),
  ];
  expect(ruleFor(rules, "7", "harga?")?.id).toBe("both");
  expect(ruleFor(rules, "7", "halo")?.id).toBe("post");
  expect(ruleFor(rules, "8", "harga?")?.id).toBe("price");
  expect(ruleFor(rules, null, "halo")?.id).toBe("any");
  expect(ruleFor(rules.slice(1), "8", "halo")).toBeUndefined();
});
