import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Glob } from "bun";
import { DEFAULT_ROLES, type TFeature, can } from "@palaloe/contracts";
import { find } from "@/constants/find";

const all = () => true;
const first = (query: string) => find(query, all)[0]?.url;

test.each([
  ["suara", "/ai-calls#voice"],
  ["elevenlabs", "/ai-calls#voice"],
  ["api key", "/ai-models#keys"],
  ["kunci api", "/ai-models#keys"],
  ["gpt", "/ai-models"],
  ["claude", "/ai-models"],
  ["delay", "/ai-calls#conversation"],
  ["telepon", "/ai-calls"],
  ["batas", "/ai-chats#limits"],
  ["embedding", "/ai-chats#knowledge"],
  ["sambungkan whatsapp", "/accounts"],
  ["2fa", "/profile/sign-in#two-step"],
  ["dark", "/appearance#starts-in"],
  ["og image", "/appearance#link"],
  ["favicon", "/appearance#logo"],
  ["notifikasi", "/profile/notifications"],
  ["undang", "/team"],
  ["virus", "/security"],
  ["templates", "/whatsapp/templates"],
  ["pipeline", "/deals"],
  ["pengingat", "/tasks"],
  ["perusahaan", "/companies"],
  ["mata uang", "/deal-stages#currency"],
  ["custom field", "/fields"],
  ["custom logic", "/ai-tools#own-tools"],
  ["webhook", "/webhooks"],
  ["openapi", "/api-keys"],
  ["signature", "/webhooks#signing"],
  ["compliance", "/ai-chats#reply-check"],
  ["mcp", "/connected-apps"],
  ["chatgpt", "/connected-apps"],
])("%s leads to %s", (query, url) => expect(first(query)).toBe(url));

test("nothing a role does not open", () => {
  const { access } = DEFAULT_ROLES.find(({ id }) => id === "AGENT")!;
  const may = (feature: TFeature) => can(access, feature, "view");
  expect(find("undang tim", may)).toEqual([]);
  expect(find("xyzzy", all)).toEqual([]);
});

test("every part it leads to is there", async () => {
  const ids = new Set<string>();
  for (const file of new Glob("src/app/**/*.tsx").scanSync())
    for (const [, id] of readFileSync(file, "utf8").matchAll(
      /<Section\s+(?:[^>]*?\s)?id="([^"]+)"/g,
    ))
      ids.add(id);
  const words = "abcdefghijklmnopqrstuvwxyz".split("");
  const parts = new Set(
    words
      .flatMap((letter) => find(letter, all, 200))
      .flatMap(({ url }) => url.split("#")[1] ?? []),
  );
  expect(parts.size).toBeGreaterThan(20);
  expect([...parts].filter((id) => !ids.has(id))).toEqual([]);
});
