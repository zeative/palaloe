import {
  LANGUAGE_CODES,
  type TLanguage,
  languageAsked,
} from "@palaloe/contracts";
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { inWords, language, sayTo, t } from "@/i18n";
import { type TSpeech, type TWord, english, sayer } from "@/i18n/say";
import { formatAgo, formatDate, money, nf } from "@/utils/format";
import { readServerWords } from "./server-words";
import { readWords } from "./words";

const others = LANGUAGE_CODES.filter((code) => code !== "en");
const speeches = new Map<TLanguage, TSpeech>();
for (const code of others)
  speeches.set(code, (await import(`@/i18n/${code}`)).default);
const id = sayer(speeches.get("id")!);

const { keys, left, unfilled, early } = await readWords();
const said = new Set(keys.map(({ key }) => key));
const server = await readServerWords();

/** The {gaps} and <tags> of a sentence, which every language has to keep. */
const marksOf = (text: string) =>
  [...text.matchAll(/\{\w+\}|<\/?\w+>/g)].map(([mark]) => mark).sort();
const formsOf = (word: TWord) =>
  typeof word === "string" ? [word] : Object.values(word);

describe("the source", () => {
  test("every sentence goes through t", () => expect(left).toEqual([]));
  test("with something for each of its gaps", () =>
    expect(unfilled).toEqual([]));
  test("and none before there is a reader", () => {
    expect(early).toEqual([]);
    // By way of a function too, which only shows when every file is read by itself.
    const alone = Bun.spawnSync(["bun", "run", "tests/read-alone.ts"]);
    expect(alone.stdout.toString()).toBe("");
    expect(alone.exitCode).toBe(0);
  }, 60_000);
});

describe.each(others)("%s", (code) => {
  const { words, server: theirs } = speeches.get(code)!;

  test("has every sentence of the app", () =>
    expect([...said].filter((key) => !(key in words))).toEqual([]));

  test("and none that is not said any more", () =>
    expect(Object.keys(words).filter((key) => !said.has(key))).toEqual([]));

  test("has every sentence of the server and the forms", () =>
    expect(
      [...server].filter(([key]) => !(key in theirs)).map((one) => one.join()),
    ).toEqual([]));

  test("keeps the gaps and the tags", () => {
    const wrong = Object.entries({ ...words, ...theirs }).filter(
      ([key, word]) =>
        formsOf(word).some(
          (form) => marksOf(form).join() !== marksOf(key).join(),
        ),
    );
    expect(wrong).toEqual([]);
  });
});

describe("what is said", () => {
  test("English is the key, without its note to translators", () => {
    expect(english.t("Open|a deal, not won or lost yet")).toBe("Open");
    expect(id.t("Open|a deal, not won or lost yet")).toBe("Berjalan");
    expect(id.t("Not a sentence of ours")).toBe("Not a sentence of ours");
  });

  test("what goes in the gaps, and nothing where there is nothing", () => {
    expect(id.t("Delete {name}?", { name: "Budi" })).toBe("Hapus Budi?");
    expect(id.t("Delete {name}?", { name: undefined })).toBe("Hapus ?");
    expect(id.t("{n} more", { n: 1204 })).toBe("1.204 lagi");
    expect(english.t("{n} more", { n: 1204 })).toBe("1,204 more");
  });

  test("one of them, and several", () => {
    const people = (say: typeof id, n: number) =>
      say.tn(n, "{n} person", "{n} people");
    expect([people(english, 1), people(english, 2)]).toEqual([
      "1 person",
      "2 people",
    ]);
    expect([people(id, 1), people(id, 2)]).toEqual(["1 orang", "2 orang"]);
    // A language with more forms than two gives one for each.
    const polish = sayer({
      language: "en",
      words: { "{n} people": { one: "{n} osoba", other: "{n} osób" } },
      server: {},
    });
    expect([people(polish, 1), people(polish, 5)]).toEqual([
      "1 osoba",
      "5 osób",
    ]);
  });

  test("a sentence with something drawn in it", () => {
    const drawn = id.tx("Tap <b>Link a device</b> and point it here", {
      b: (text) => <b>{text}</b>,
    });
    expect(renderToStaticMarkup(drawn)).toBe(
      "Ketuk <b>Tautkan perangkat</b> dan arahkan ke sini",
    );
  });

  test("the server's own, with whatever stands in it", () => {
    expect(id.said("Wrong password")).toBe("Kata sandi salah");
    expect(id.said("25 stages is the most there can be")).toBe(
      "Paling banyak 25 tahap",
    );
    expect(id.said("The AI could not answer: It did not answer in time")).toBe(
      "AI gagal menjawab: Tidak dijawab tepat waktu",
    );
    expect(id.said("Toko Kopi Senja")).toBe("Toko Kopi Senja");
    expect(english.said("Wrong password")).toBe("Wrong password");
  });

  test("numbers, money and dates as they are written there", () => {
    const names = inWords(() => [t("Today")]);
    const now = new Date("2026-12-30T05:00:00Z");
    const sayAll = () => [
      nf.format(4_500_000),
      money(4_500_000, "IDR").replace(/\s/g, " "),
      formatDate("2026-08-17T05:00:00Z"),
      formatAgo("2026-12-30T02:00:00Z", now.getTime()),
      names()[0],
    ];
    expect(sayAll()).toEqual([
      "4,500,000",
      "Rp 4,500,000",
      expect.stringContaining("17 Aug"),
      "3h ago",
      "Today",
    ]);
    sayTo(id);
    try {
      expect(language()).toBe("id");
      expect(sayAll()).toEqual([
        "4.500.000",
        "Rp 4.500.000",
        expect.stringContaining("17 Agu"),
        "3 jam lalu",
        "Hari ini",
      ]);
    } finally {
      sayTo(english);
    }
  });
});

test.each([
  ["id-ID,id;q=0.9,en-US;q=0.8", "id"],
  ["en-US,en;q=0.9,id;q=0.8", "en"],
  ["fr-FR,id;q=0.4", "id"],
  ["de", null],
  ["id;q=0, en;q=0.1", "en"],
  [null, null],
] as const)("a browser that asks for %p reads it in %p", (accepts, code) =>
  expect(languageAsked(accepts)).toBe(code),
);
