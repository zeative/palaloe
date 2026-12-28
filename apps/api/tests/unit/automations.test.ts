import { describe, expect, test } from "bun:test";
import {
  automationSchema,
  type TAutomationCondition,
  type TAutomationTrigger,
} from "@palaloe/contracts";
import {
  addressed,
  chosen,
  hasWord,
  isFor,
  isWithin,
  type TOccasion,
  writer,
} from "$modules/crm/automation.match";
import { contentOf } from "$pkg/tiktok";

const what = (extra: Partial<TOccasion> = {}): TOccasion => ({
  trigger: "message",
  channelId: "wa",
  stageId: null,
  tags: [],
  at: new Date("2026-12-28T03:00:00Z"),
  ...extra,
});
const words = (...values: string[]): TAutomationCondition => ({
  field: "words",
  is: true,
  values,
});

test("a word counts as a word, whatever is around it", () => {
  expect(hasWord("Harga berapa kak?", "harga")).toBe(true);
  expect(hasWord("HARGA!!", "harga")).toBe(true);
  expect(hasWord("kepada siapa", "ada")).toBe(false);
  expect(hasWord("mau order dong", "mau order")).toBe(true);
  expect(hasWord("keren🔥🔥", "🔥")).toBe(true);
  expect(hasWord("1.5 kg?", "1.5")).toBe(true);
  expect(hasWord("125 kg", "1.5")).toBe(false);
});

describe("conditions", () => {
  const holds = (one: TAutomationCondition, extra: Partial<TOccasion>) =>
    isFor({ conditions: [one] }, what(extra));

  test("each one can be turned around", () => {
    const vip = { field: "tag", values: ["vip"] } as const;
    const tags = ["vip", "grosir"];
    expect(holds({ ...vip, values: ["vip"], is: true }, { tags })).toBe(true);
    expect(holds({ ...vip, values: ["vip"], is: false }, { tags })).toBe(false);
    expect(holds({ ...vip, values: ["vip"], is: false }, {})).toBe(true);
  });

  test("a tag they were just given is not one they had", () => {
    const vip = { field: "tag", is: true, values: ["vip"] } as const;
    expect(
      holds({ ...vip, values: ["vip"] }, { tags: ["vip"], newTags: ["baru"] })
    ).toBe(false);
  });

  test("a post is one of an account", () => {
    const post: TAutomationCondition = {
      field: "post",
      is: true,
      values: [{ channelId: "ig", id: "7" }],
    };
    expect(holds(post, { channelId: "ig", postId: "7" })).toBe(true);
    expect(holds(post, { channelId: "tt", postId: "7" })).toBe(false);
  });

  test("all of them have to hold", () => {
    const conditions = [
      words("harga"),
      { field: "account" as const, is: true, values: ["wa"] },
    ];
    expect(isFor({ conditions }, what({ text: "harga?" }))).toBe(true);
    expect(
      isFor({ conditions }, what({ text: "harga?", channelId: "ig" }))
    ).toBe(false);
  });
});

test("who follows whom on Instagram", () => {
  const follows = (is: boolean, ...values: ("us" | "them" | "both")[]) => ({
    conditions: [{ field: "follows" as const, is, values }],
  });
  const friends = what({ follows: { us: true, them: true } });
  const fan = what({ follows: { us: true, them: false } });
  expect(isFor(follows(true, "both"), friends)).toBe(true);
  expect(isFor(follows(true, "both"), fan)).toBe(false);
  expect(isFor(follows(true, "us"), fan)).toBe(true);
  expect(isFor(follows(true, "them"), fan)).toBe(false);
  expect(isFor(follows(false, "both"), fan)).toBe(true);
  // Elsewhere nobody follows anyone.
  expect(isFor(follows(true, "us", "them", "both"), what())).toBe(false);
});

describe("hours", () => {
  const office = {
    field: "hours" as const,
    is: true,
    from: "09:00",
    to: "17:00",
    days: [1, 2, 3, 4, 5],
    zone: "Asia/Jakarta",
  };
  const at = (iso: string) => new Date(iso);
  test("are those of the zone they were set in", () => {
    // Monday, 10:00 and 17:00 in Jakarta.
    expect(isWithin(at("2026-12-28T03:00:00Z"), office)).toBe(true);
    expect(isWithin(at("2026-12-28T10:00:00Z"), office)).toBe(false);
    // Sunday.
    expect(isWithin(at("2026-12-27T03:00:00Z"), office)).toBe(false);
  });
  test("can go past midnight", () => {
    const night = { ...office, from: "22:00", to: "02:00", days: [5] };
    // Friday 23:00, Saturday 01:00, Saturday 23:00.
    expect(isWithin(at("2026-12-25T16:00:00Z"), night)).toBe(true);
    expect(isWithin(at("2026-12-25T18:00:00Z"), night)).toBe(true);
    expect(isWithin(at("2026-12-26T16:00:00Z"), night)).toBe(false);
  });
});

test("the one that says most has the last word, and is the one to write", () => {
  const rule = (
    id: string,
    conditions: TAutomationCondition[],
    trigger: TAutomationTrigger = "comment"
  ) => ({
    id,
    trigger,
    conditions,
    actions: [{ type: "message" as const, text: id }],
  });
  const post: TAutomationCondition = {
    field: "post",
    is: true,
    values: [{ channelId: "ig", id: "7" }],
  };
  const rules = [
    rule("both", [post, words("harga")]),
    rule("any", []),
    rule("price", [words("harga")]),
    rule("post", [post]),
  ];
  const picked = (text: string, postId: string) =>
    writer(
      chosen(
        rules,
        what({ trigger: "comment", channelId: "ig", text, postId })
      ),
      "message"
    )?.id;
  expect(picked("harga?", "7")).toBe("both");
  expect(picked("halo", "7")).toBe("post");
  expect(picked("harga?", "8")).toBe("price");
  expect(picked("halo", "8")).toBe("any");
});

test("a message has their first name in it, or no gap where it was", () => {
  expect(addressed("Hi {name}, welcome!", "Sari Wulandari")).toBe(
    "Hi Sari, welcome!"
  );
  expect(addressed("Hi {name}, welcome!", null)).toBe("Hi, welcome!");
  expect(addressed("Halo {name}!", " ")).toBe("Halo!");
});

describe("what can be saved", () => {
  const save = (extra: object) =>
    automationSchema.safeParse({
      trigger: "message",
      conditions: [],
      actions: [{ type: "message", text: "Halo" }],
      ...extra,
    }).success;
  test("only what goes with the trigger", () => {
    expect(save({})).toBe(true);
    expect(save({ actions: [] })).toBe(false);
    expect(save({ actions: [{ type: "comment", text: "Cek DM" }] })).toBe(
      false
    );
    expect(
      save({
        conditions: [
          { field: "post", is: true, values: [{ channelId: "a", id: "7" }] },
        ],
      })
    ).toBe(false);
  });
  test("each action once", () => {
    const one = { type: "message", text: "Halo" };
    expect(save({ actions: [one, one] })).toBe(false);
  });
});

test("TikTok's long numbers stay whole, and what people write is left alone", () => {
  expect(
    contentOf({
      content:
        '{"comment_id":7247303576418566913,"parent_comment_id":0,"text":{"body":"nota: 1234567890123456789, ya"}}',
    })
  ).toEqual({
    comment_id: "7247303576418566913",
    parent_comment_id: "0",
    text: { body: "nota: 1234567890123456789, ya" },
  });
  expect(contentOf({ content: "{" })).toEqual({});
});
