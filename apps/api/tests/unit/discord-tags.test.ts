import { describe, expect, test } from "bun:test";
import {
  encodeMentions,
  partsOfText,
  type TDiscordMention,
} from "@palaloe/contracts";
import { cardsIn, pictureOf, picturesIn, wordsIn } from "$pkg/discord/cards";

const sari: TDiscordMention = { kind: "person", id: "1", text: "@Sari" };
const dewi: TDiscordMention = { kind: "person", id: "2", text: "@Sari Dewi" };

describe("what is tagged in a text", () => {
  test("the longer name first, and never half a word", () => {
    expect(partsOfText("@Sari Dewi, @Sari @Sarinah", [sari, dewi])).toEqual([
      dewi,
      ", ",
      sari,
      " @Sarinah",
    ]);
    expect(partsOfText("halo")).toEqual(["halo"]);
    expect(partsOfText("", [sari])).toEqual([]);
  });

  test("goes out the way Discord wants it", () => {
    expect(
      encodeMentions("@here @Ops #umum :joget:!", [
        { kind: "everyone", id: "here", text: "@here" },
        { kind: "role", id: "3", text: "@Ops" },
        { kind: "room", id: "4", text: "#umum" },
        { kind: "emoji", id: "5", text: ":joget:", isAnimated: true },
      ])
    ).toBe("@here <@&3> <#4> <a:joget:5>!");
  });
});

describe("what a program laid out", () => {
  const plain = (text: string) => text;

  test("the newer kind, made of parts, is words, pictures and buttons", () => {
    const message = {
      components: [
        {
          type: 17,
          components: [
            { type: 10, content: "## Rekap" },
            {
              type: 9,
              components: [{ type: 10, content: "Naik 12%" }],
              accessory: { type: 2, label: "Buka", url: "https://x.test" },
            },
            {
              type: 12,
              items: [
                {
                  media: {
                    url: "http://10.0.0.1/a.png",
                    proxy_url: "https://media.discordapp.net/a.png",
                  },
                },
                { media: { proxy_url: "https://evil.test/b.png" } },
              ],
            },
          ],
        },
      ],
    };
    expect(wordsIn(message)).toBe("## Rekap\nNaik 12%");
    expect(cardsIn(message, plain)).toEqual({
      type: "cards",
      cards: [],
      buttons: [{ label: "Buka", url: "https://x.test" }],
    });
    // Only Discord's own copy is ever fetched.
    const pictures = picturesIn(message);
    expect(pictures).toHaveLength(1);
    expect(pictureOf(message, String(pictures[0]?.id))).toBe(
      "https://media.discordapp.net/a.png"
    );
  });

  test("a link's preview is none, and an address has to be one", () => {
    expect(
      cardsIn({ embeds: [{ type: "link", title: "x" }] }, plain)
    ).toBeNull();
    expect(
      cardsIn({ embeds: [{ title: "x", url: "javascript:alert(1)" }] }, plain)
    ).toMatchObject({ cards: [{ title: "x", url: null }] });
  });
});
