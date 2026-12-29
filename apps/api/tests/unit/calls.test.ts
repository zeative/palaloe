import { afterAll, describe, expect, test } from "bun:test";
import { appendFileSync, writeFileSync } from "node:fs";
import { pickUp, type TPhone, type TScene } from "../phone";

/**
 * What a caller should be able to count on, played in real time and all at once.
 *
 *   TIMELINES=/tmp/timelines.txt bun test tests/unit/calls.test.ts
 *
 * writes down who said what when.
 */

const file = process.env.TIMELINES;
if (file) writeFileSync(file, "");

const HELLO =
  "Halo kak, dengan toko Senja, aku asisten AI-nya. Ada yang bisa dibantu?";
const LONG =
  "Yang item tinggal dua kak, ukurannya M sama L. Harganya seratus lima puluh ribu, itu sudah termasuk ongkir ke Jakarta. Kalau pesan sekarang, besok pagi sudah dikirim dari gudang kami.";

/** Plays it, keeps its timeline, and closes it whatever happens. */
const scene = (
  name: string,
  what: TScene,
  play: (phone: TPhone) => Promise<void>
) =>
  test.concurrent(name, async () => {
    const phone = await pickUp({
      ...what,
      talk: what.talk,
    });
    try {
      await play(phone);
    } finally {
      if (file) {
        const turns = phone.asked.at(-1)?.turns ?? [];
        appendFileSync(
          file,
          `\n=== ${name}\n${phone.timeline()}\n  silent: ${phone
            .silences()
            .map(
              ({ from, ms }) =>
                `${(ms / 1000).toFixed(1)} s from ${(from / 1000).toFixed(1)}`
            )
            .join(
              ", "
            )}\n  the model was last asked with:\n${turns.map((line) => `    ${line}`).join("\n")}\n`
        );
      }
      await phone.over();
    }
  }, 90_000);
/** Greets, and then says these one after the other, the last one again and again. */
const says =
  (...answers: string[]) =>
  (_asked: string, _turns: string[], n: number) =>
    n === 1 ? HELLO : (answers[Math.min(n - 2, answers.length - 1)] as string);

describe("the first seconds", () => {
  scene(
    "'Halo?' right after picking up does not cost the owner's greeting",
    {
      greeting:
        "Halo, dengan toko Senja, aku asisten AI-nya. Ada yang bisa dibantu?",
      model: () => "Halo kak, ada yang bisa aku bantu?",
    },
    async (phone) => {
      await phone.customer("Halo?");
      await phone.answered(1_500);
      expect(phone.heard().join(" ")).toContain("dengan toko Senja");
    }
  );
  scene(
    "'Halo?' while it thinks of its greeting does not make it begin again",
    {
      model: (_q, _t, n) =>
        n === 1
          ? HELLO
          : "Halo kak, aku asisten AI toko Senja. Ada yang bisa dibantu?",
    },
    async (phone) => {
      await Bun.sleep(400);
      await phone.customer("Halo?");
      await phone.answered(1_500);
      expect(phone.asked.length).toBe(1);
    }
  );
  scene(
    "'Halo?' over its greeting: it is not cut off and does not introduce itself twice",
    {
      model: (_q, _t, n) =>
        n === 1
          ? HELLO
          : "Halo kak, aku asisten AI toko Senja. Ada yang bisa dibantu?",
    },
    async (phone) => {
      await phone.saying("Halo kak", 700);
      await phone.customer("Halo?");
      await phone.answered(1_500);
      expect(phone.log.some(({ what }) => what.startsWith("is cut off"))).toBe(
        false
      );
      expect(phone.asked.length).toBe(1);
    }
  );
});

describe("they pause in the middle", () => {
  scene(
    "an address in parts",
    {
      model: says(
        "Oke, Jalan Mawar ya kak. Nomor berapa?",
        "Siap, nomor dua belas. RT RW-nya?",
        "Oke, sudah aku catat ya."
      ),
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("alamatnya di Jalan Mawar");
      await Bun.sleep(1_300);
      await phone.customer("nomor dua belas");
      await Bun.sleep(1_300);
      await phone.customer("RT tiga RW lima");
      await phone.answered();
      // Nothing they said is lost, whatever came between.
      const all = phone.asked
        .at(-1)
        ?.turns.filter((line) => line.startsWith("user"))
        .join(" ");
      expect(all).toContain("Jalan Mawar");
      expect(all).toContain("nomor dua belas");
      expect(all).toContain("RT tiga RW lima");
    }
  );
  scene(
    "a phone number in groups is not talked over",
    {
      model: says(
        "Oke, terus kak?",
        "Lanjut kak.",
        "Kosong delapan satu dua, tiga empat lima enam, tujuh delapan sembilan kosong. Bener kak?"
      ),
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("nomorku kosong delapan satu dua");
      await Bun.sleep(1_500);
      await phone.customer("tiga empat lima enam");
      await Bun.sleep(1_500);
      await phone.customer("tujuh delapan sembilan kosong");
      await phone.answered();
      expect(
        phone.log.filter(
          ({ what }) => what === "holds" || what.startsWith("is cut off")
        )
      ).toEqual([]);
    }
  );
  scene(
    "'aku mau pesan yang... eh... yang warna item'",
    { model: says("Yang item ya kak, siap.") },
    async (phone) => {
      await phone.answered();
      await phone.customer("aku mau pesan yang", { isDone: false });
      await Bun.sleep(900);
      await phone.customer("eh", { isDone: false });
      await Bun.sleep(900);
      await phone.customer("yang warna item");
      await phone.answered();
      expect(phone.asked.length).toBe(2);
      expect(phone.asked[1]?.turns.at(-1)).toContain(
        "aku mau pesan yang eh yang warna item"
      );
    }
  );
});

describe("they answer with its own words", () => {
  const CHOICE = "Ada dua warna kak. Mau yang item atau yang putih kak?";
  scene(
    "'yang item' before 'Mau yang item atau yang putih kak?' is quite over",
    { model: says(CHOICE, "Siap, yang item ya.") },
    async (phone) => {
      await phone.answered();
      await phone.customer("kaosnya ada warna apa aja?");
      await phone.saying("Mau yang item", 1_400);
      await phone.customer("yang item");
      await Bun.sleep(6_000);
      expect(phone.heard().at(-1)).toContain("Siap");
    }
  );
  scene(
    "'yang item dua aja' to the same question: the order arrives",
    { model: says(CHOICE, "Siap, yang item dua ya.") },
    async (phone) => {
      await phone.answered();
      await phone.customer("kaosnya ada warna apa aja?");
      await phone.saying("Mau yang item", 1_400);
      await phone.customer("yang item dua aja");
      await Bun.sleep(4_000);
      expect(phone.asked.at(-1)?.turns.at(-1)).toContain("yang item");
    }
  );
  scene(
    "'iya, dua belas Jalan Mawar' when it reads the address back",
    {
      model: says(
        "Aku ulangi ya kak, Jalan Mawar nomor dua belas, Bandung. Bener?",
        "Oke, aku kirim ke sana."
      ),
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("kirim ke Jalan Mawar nomor dua belas Bandung");
      await phone.answered(100);
      await phone.customer("iya Jalan Mawar nomor dua belas");
      await Bun.sleep(4_000);
      expect(phone.heard().at(-1)).toContain("Oke");
    }
  );
});

describe("over its words", () => {
  const over = (
    name: string,
    words: string,
    check: (phone: TPhone) => void,
    how: Partial<TScene> = {}
  ) =>
    scene(
      `"${words}": ${name}`,
      { model: says(LONG, "Gimana kak?"), ...how },
      async (phone) => {
        await phone.answered();
        await phone.customer("yang item masih ada?");
        await phone.saying("Yang item", 900);
        await phone.customer(words);
        await phone.answered(600);
        check(phone);
      }
    );
  const isCut = (phone: TPhone) =>
    phone.log.some(({ what }) => what.startsWith("is cut off"));
  const isWhole = (phone: TPhone) => {
    expect(isCut(phone)).toBe(false);
    expect(phone.heard().join(" ")).toContain("gudang kami.");
  };
  over("goes on", "iya", isWhole);
  over("goes on", "he eh", isWhole);
  over("goes on", "oh gitu", isWhole);
  over("goes on", "oke siap", isWhole);
  over("goes on", "iya bener kak", isWhole);
  over("goes on: it is no 'no'", "nggak apa apa lanjut aja", isWhole);
  over("goes on: agreeing in two words", "oh iya udah paham", isWhole);
  over("stops", "nggak", (phone) => expect(isCut(phone)).toBe(true));
  over("stops", "loh kok mahal banget", (phone) =>
    expect(isCut(phone)).toBe(true)
  );
  over("stops", "ongkirnya berapa ke Bandung", (phone) =>
    expect(isCut(phone)).toBe(true)
  );
  over(
    "stops, and what it said is known to the word",
    "bukan yang item kak yang putih",
    (phone) => {
      expect(isCut(phone)).toBe(true);
      // It was cut in its first sentence: the model must not think it told them the
      // sizes. What it had written by then is short of them, or stands there whole
      // with a word on how much of it was heard.
      const [mine = "", theirs = ""] =
        phone.asked.at(-1)?.turns.slice(-2) ?? [];
      const heard = /You were cut off after: "([^"]*)"/.exec(theirs)?.[1];
      expect(heard ?? mine).not.toContain("ukurannya M sama L");
    }
  );
  over("stops", "tunggu bentar", (phone) => expect(isCut(phone)).toBe(true));

  // The words of someone else look like theirs. Only the ear's filter can tell.
  scene(
    "an 'iya' to a question it asked halfway is not forgotten",
    {
      model: says(
        "Mau dikirim hari ini kak? Kalau pesan sebelum jam tiga, besok pagi udah sampai Bandung.",
        "Oke, aku catat ya."
      ),
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("aku ambil satu");
      await phone.saying("Mau dikirim", 1_600);
      await phone.customer("iya kak");
      await Bun.sleep(9_000);
      expect(phone.heard().at(-1)).toContain("Oke");
    }
  );
  scene(
    "a radio behind them does not keep it from answering",
    { model: says("Ada kak, tinggal dua.") },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      const after = phone.now();
      await Bun.sleep(500);
      for (let i = 0; i < 9; i++) {
        await phone.noise("cinta");
        await Bun.sleep(450);
      }
      await phone.answered(600);
      expect(phone.waited(after)).toBeLessThan(3_000);
    }
  );

  scene(
    "someone next to them talks: it stops, and is back within 3 s",
    { model: says(LONG, "Maaf kak, gimana?") },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await phone.saying("Yang item", 900);
      await phone.customer("Bu ini ditaruh di mana ya", { who: "bystander" });
      const after = phone.now();
      await phone.answered(600);
      expect(phone.waited(after)).toBeLessThan(3_000);
    }
  );
  scene(
    "a cough while it speaks: it goes on",
    { model: says(LONG) },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await phone.saying("Yang item", 900);
      await phone.noise("yang ada");
      await phone.answered(600);
      isWhole(phone);
    }
  );
  scene(
    "patient (pause: long), it does not start again before they are done",
    {
      model: says(LONG, "Oke, gimana kak?"),
      how: { pause: "long" },
      times: { turnSilence: 1_000, vadSilence: 2_500 },
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await phone.saying("Yang item", 900);
      await phone.customer("eh tunggu kak soalnya", { isDone: false });
      await phone.answered(600);
      expect(phone.stuttered).toBe(false);
    }
  );
});

describe("nobody says anything", () => {
  scene(
    "after 12 s it asks whether they are still there",
    { model: says("Mau yang item atau yang putih kak?") },
    async (phone) => {
      await phone.answered();
      await phone.customer("kaosnya masih ada?");
      await phone.answered();
      const before = phone.said.length;
      await Bun.sleep(12_000);
      expect(phone.said.length).toBeGreaterThan(before);
    }
  );
});

describe("a tool", () => {
  const look = (_q: string, turns: string[], n: number) =>
    n === 1
      ? HELLO
      : turns.join().includes("<result")
        ? "Pesanannya sudah di jalan kak, besok sampai."
        : {
            text: "Sebentar ya kak, aku cek dulu.",
            tool: "check_order",
            args: { order_number: "INV1" },
          };
  for (const [ms, most] of [
    [500, 3_000],
    [3_000, 3_000],
    [15_000, 5_500],
  ] as const) {
    scene(
      `that takes ${ms / 1000} s: never more than ${most / 1000} s of silence`,
      { model: look, tools: { check_order: { ms } } },
      async (phone) => {
        await phone.answered();
        await phone.customer("pesananku sampai mana?");
        await phone.saying("Pesanannya", 500, 30_000);
        expect(phone.silences(most)).toEqual([]);
      }
    );
  }
  scene(
    "that fails: it says so",
    {
      model: (q, turns, n) =>
        turns.at(-1)?.includes("error")
          ? "Maaf kak, datanya lagi nggak kebuka."
          : look(q, turns, n),
      tools: { check_order: { ms: 300, fails: true } },
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("pesananku sampai mana?");
      await phone.saying("Maaf", 100);
    }
  );
  scene(
    "while it looks, 'oke kak ditunggu' does not make it look again",
    { model: look, tools: { check_order: { ms: 5_000 } } },
    async (phone) => {
      await phone.answered();
      await phone.customer("pesananku sampai mana?");
      await phone.saying("Sebentar", 1_900);
      await Bun.sleep(400);
      await phone.customer("oke kak ditunggu ya");
      await phone.saying("Pesanannya", 500, 20_000);
      expect(phone.ran.map(({ name }) => name)).toEqual(["check_order"]);
    }
  );
  scene(
    "with an effect is done once: they are handed over one time",
    {
      model: (_q, turns, n) =>
        n === 1
          ? HELLO
          : turns.join().includes("<result")
            ? "Sudah aku teruskan ke tim ya kak."
            : {
                text: "Oke kak, aku sambungkan ke tim ya.",
                tool: "escalate_to_human",
                args: { reason: "refund" },
              },
      tools: { escalate_to_human: { ms: 2_500 } },
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("aku mau refund aja");
      await phone.saying("sambungkan", 1_000);
      await phone.customer("cepetan ya kak");
      await phone.answered(2_500, 12_000);
      expect(phone.ran.map(({ name }) => name)).toEqual(["escalate_to_human"]);
    }
  );
  scene(
    "a cough while it looks does not leave them in silence for good",
    { model: look, tools: { check_order: { ms: 2_500 } } },
    async (phone) => {
      await phone.answered();
      await phone.customer("pesananku sampai mana?");
      await phone.saying("Sebentar", 1_900);
      await Bun.sleep(700);
      await phone.noise("besok");
      await Bun.sleep(9_000);
      expect(phone.heard().at(-1)).toContain("Pesanannya");
    }
  );
  scene(
    "thought of too early (isEarly) has no effect until they are done",
    {
      model: (_q, turns, n) =>
        n === 1
          ? HELLO
          : turns.at(-1)?.includes("<result")
            ? "Sudah ya kak."
            : {
                text: "Oke kak.",
                tool: "save_deal",
                args: {},
                firstWord: 100,
                argsMs: 20,
              },
      tools: { save_deal: { ms: 50 } },
      times: { turnSilence: 1_500 },
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("aku mau pesan dua");
      await Bun.sleep(1_200);
      expect(phone.asked.length).toBe(2);
      expect(phone.ran).toEqual([]);
      await phone.customer("eh nggak jadi satu aja");
      await phone.answered(1_500);
      expect(phone.ran).toHaveLength(1);
    }
  );
});

describe("something goes wrong behind it", () => {
  const slow = (firstWord: number) => (_q: string, _t: string[], n: number) =>
    n === 1 ? HELLO : { text: "Ada kak, tinggal dua.", firstWord };
  for (const s of [2, 5]) {
    scene(
      `the model takes ${s} s: they hear something within 2.8 s`,
      { model: slow(s * 1000) },
      async (phone) => {
        await phone.answered();
        await phone.customer("yang item masih ada?");
        const after = phone.now();
        await phone.answered(800, 20_000);
        expect(phone.waited(after)).toBeLessThan(2_800);
      }
    );
  }
  scene(
    "the model does not answer at all: they hear why, and the call goes on",
    {
      model: (_q, _t, n) =>
        n === 2
          ? { text: "Ada", firstWord: 32_000 }
          : n === 1
            ? HELLO
            : "Ada kak.",
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await phone.saying("Ada kak", 100, 30_000);
      expect(phone.overAt).toBeNull();
      expect(phone.silences(6_000)).toEqual([]);
    }
  );
  scene(
    "it stops writing halfway: it does not hang for good",
    {
      model: (_q, _t, n) =>
        n === 2
          ? {
              text: "Ada kak, yang item tinggal dua, terus yang putih masih banyak.",
              stallAfter: 34,
            }
          : n === 1
            ? HELLO
            : "Ada kak.",
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await Bun.sleep(14_000);
      expect(phone.silences(8_000)).toEqual([]);
    }
  );
  scene(
    "an empty answer: they are not left in silence",
    { model: (_q, _t, n) => (n === 1 ? HELLO : "") },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await Bun.sleep(8_000);
      expect(phone.silences(5_000)).toEqual([]);
    }
  );
  scene(
    "the model is overloaded for a moment (three times 529): the call goes on",
    {
      model: (_q, _t, n) =>
        n === 1 ? HELLO : n <= 4 ? { fail: 529 } : "Ada kak, tinggal dua.",
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await Bun.sleep(9_000);
      expect(phone.overAt).toBeNull();
      expect(phone.heard().at(-1)).toContain("tinggal dua");
    }
  );
  scene(
    "the voice is refused twice for one sentence: the call goes on",
    {
      model: says("Ada kak, tinggal dua. Mau dipesan sekarang?"),
      voiceFails: (text) =>
        text.includes("tinggal dua") ? "refused" : undefined,
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await Bun.sleep(5_000);
      expect(phone.overAt).toBeNull();
    }
  );
  scene(
    "the voice breaks off in one sentence: the call goes on",
    {
      model: says("Ada kak, yang item tinggal dua. Mau dipesan sekarang?"),
      voiceFails: (text) =>
        text.includes("tinggal dua") ? "middle" : undefined,
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await Bun.sleep(6_000);
      expect(phone.overAt).toBeNull();
    }
  );
  scene(
    "the ear's socket drops: it opens another one, and the call goes on",
    { model: says("Ada kak.") },
    async (phone) => {
      await phone.answered();
      phone.dropEar();
      await Bun.sleep(2_000);
      expect(phone.overAt).toBeNull();
      expect(phone.earsOpened).toBe(2);
    }
  );
});

describe("an ear that keeps its connection and writes nothing down", () => {
  /** Somebody speaks for so long, as frames of a call. */
  const speak = async (phone: TPhone, ms: number, level = 3_000) => {
    for (let at = 0; at < ms; at += 60) {
      phone.hear(
        Int16Array.from({ length: 960 }, (_, i) =>
          Math.round(level * Math.sin(i / 5))
        )
      );
      await Bun.sleep(60);
    }
  };
  scene(
    "another one is opened, and hears again what was said",
    { model: says("Ada kak.") },
    async (phone) => {
      await phone.answered();
      const { framesHeard } = phone;
      await speak(phone, 1_500);
      await speak(phone, 1_000, 0);
      expect(phone.earsOpened).toBe(1);
      await speak(phone, 1_200, 0);
      expect(phone.earsOpened).toBe(2);
      // What they said is not only with the deaf one.
      expect(phone.framesHeard - framesHeard).toBeGreaterThan(75);
      await phone.customer("yang item masih ada?");
      await phone.saying("Ada kak");
      expect(phone.overAt).toBeNull();
    }
  );
  scene(
    "a street that never says a word does not open one after another",
    { model: says("Ada kak.") },
    async (phone) => {
      await phone.answered();
      await speak(phone, 14_000);
      expect(phone.earsOpened).toBeLessThanOrEqual(3);
      // Nor is a call ended for it.
      expect(phone.overAt).toBeNull();
    }
  );
});

describe("saying goodbye", () => {
  const bye = (_q: string, _t: string[], n: number) =>
    n === 1
      ? HELLO
      : n === 2
        ? {
            text: "Sama-sama kak, ditunggu orderannya. Dadah!",
            tool: "hang_up",
            argsMs: 50,
          }
        : "Oh iya, ada kak. Mau yang ukuran M?";
  scene(
    "its last words are heard to the end",
    { model: bye },
    async (phone) => {
      await phone.answered();
      await phone.customer("oke makasih ya kak");
      await phone.answered(3_000);
      expect(phone.heard().join(" ")).toEndWith(
        "Sama-sama kak, ditunggu orderannya. Dadah!"
      );
      expect(phone.overAt).not.toBeNull();
    }
  );
  scene(
    "'eh kak satu lagi' while it says goodbye: the call goes on",
    { model: bye },
    async (phone) => {
      await phone.answered();
      await phone.customer("oke makasih ya kak");
      await phone.saying("Sama-sama", 1_200);
      await phone.customer("eh kak satu lagi topinya ada?");
      await phone.answered(2_500);
      expect(phone.overAt).toBeNull();
      expect(phone.heard().at(-1)).toContain("ukuran M?");
    }
  );
  scene(
    "it hangs up without a word: they hear a goodbye first",
    {
      model: (_q, _t, n) => (n === 1 ? HELLO : { tool: "hang_up", argsMs: 50 }),
    },
    async (phone) => {
      await phone.answered();
      const before = phone.said.length;
      await phone.customer("udah kak matikan aja");
      await phone.answered(3_000);
      expect(phone.said.length).toBeGreaterThan(before);
    }
  );
});

describe("a long call", () => {
  scene(
    "after 40 questions it still knows the order it looked up at the start",
    {
      model: (_q, turns, n) =>
        n === 1
          ? "Halo kak."
          : turns.at(-1)?.includes("<result")
            ? "Sudah dikirim kak."
            : n === 2
              ? { text: "Sebentar.", tool: "check_order", argsMs: 1 }
              : "Oke kak.",
      tools: {
        check_order: {
          ms: 1,
          answer: '{"order":"INV-777","trackingNumber":"JX123"}',
        },
      },
      times: {
        firstWord: 5,
        letters: 5_000,
        firstSound: 5,
        letter: 6,
        ear: 5,
        turnSilence: 15,
        faster: 20,
      },
    },
    async (phone) => {
      await phone.answered(60);
      await phone.customer("namaku Sari pesananku sampai mana");
      await phone.answered(150);
      for (let i = 0; i < 40; i++) {
        await phone.customer(`pertanyaan nomor ${i} gimana`);
        await phone.answered(60, 3_000);
      }
      const turns = phone.asked.at(-1)?.turns.join("\n") ?? "";
      expect(turns).toContain("JX123");
    }
  );
});

/** A television in the room: a voice, and nothing that an ear writes down. */
function television(phone: TPhone) {
  let isOn = true;
  const plays = async () => {
    for (let at = 0; isOn && phone.overAt === null; at += 60) {
      const level = at % 1_200 < 900 ? 1_500 : 60;
      phone.hear(
        Int16Array.from({ length: 960 }, (_, i) =>
          Math.round(level * Math.sin(i / 5))
        )
      );
      await Bun.sleep(60);
    }
  };
  void plays();
  return () => {
    isOn = false;
  };
}

describe("what a review of it found", () => {
  const bye = (_q: string, _t: string[], n: number) =>
    n === 1
      ? HELLO
      : n === 2
        ? {
            text: "Sama-sama kak, ditunggu orderannya. Dadah!",
            tool: "hang_up",
            argsMs: 50,
          }
        : "Oh iya, ada kak.";
  scene(
    "nobody is hung up on while they speak, right after its goodbye",
    { model: bye },
    async (phone) => {
      await phone.answered();
      await phone.customer("oke makasih ya kak");
      await phone.answered(300);
      await phone.customer(
        "eh kak satu lagi kalau topi yang warna biru itu masih ada nggak ya stoknya"
      );
      await phone.answered(2_500);
      expect(phone.overAt).toBeNull();
      expect(phone.heard().at(-1)).toContain("Oh iya");
    }
  );
  scene(
    "nor when they come back during the last goodbye of a silent call",
    {
      model: (_q, turns, n) =>
        n === 1
          ? HELLO
          : turns.at(-1)?.includes("Still nothing")
            ? "Ya udah kak, aku tutup dulu ya, kalau butuh apa-apa telepon lagi aja. Dadah!"
            : turns.at(-1)?.includes("said nothing")
              ? "Halo kak, masih di sana?"
              : "Ada kak, tinggal dua.",
    },
    async (phone) => {
      await phone.saying("aku tutup dulu", 900, 60_000);
      await phone.customer("eh maaf kak tadi lagi ada tamu");
      await phone.answered(2_500);
      expect(phone.overAt).toBeNull();
      expect(phone.heard().at(-1)).toContain("tinggal dua");
    }
  );
  scene(
    "a television behind them ends no call",
    { model: says("Ada kak, harganya seratus lima puluh ribu ya.") },
    async (phone) => {
      const off = television(phone);
      await phone.answered(300);
      for (let i = 0; i < 9; i++) {
        await phone.customer("kalau yang ini berapa");
        await phone.answered(400);
      }
      off();
      expect(phone.overAt).toBeNull();
      expect(phone.earsOpened).toBeLessThan(8);
    }
  );
  scene(
    "a voice that says nothing at all is told to the team soon",
    { model: says("Ada kak."), voiceFails: () => "refused" },
    async (phone) => {
      await Bun.sleep(3_000);
      await phone.customer("Halo?");
      await phone.customer("yang item masih ada?");
      await Bun.sleep(4_000);
      expect(phone.lost).not.toBeNull();
    }
  );
  for (const words of ["Halo", "selamat siang kak"]) {
    scene(
      `"${words}" right after its greeting is answered`,
      { model: says("Iya kak, gimana?") },
      async (phone) => {
        await phone.answered(300);
        await phone.customer(words);
        await phone.answered(800);
        expect(phone.asked.at(-1)?.turns.at(-1)).toBe(`user: ${words}`);
        expect(phone.lines.map(({ text }) => text)).toContain(words);
      }
    );
  }
  scene(
    "a breath in the middle, and it still knows where it was cut off",
    { model: says(LONG, "Oke kak.") },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await phone.saying("Harganya", 900);
      await phone.customer("ongkirnya berapa");
      await Bun.sleep(300);
      await phone.customer("ke Bandung");
      await phone.answered();
      const last = phone.asked.at(-1)?.turns.at(-1) ?? "";
      expect(last).toContain("cut off after");
      expect(last).toContain("ongkirnya berapa ke Bandung");
      expect(last).not.toContain("gudang");
    }
  );
  scene(
    "the ear takes their words back: it is told where it was",
    { model: says(LONG, "Oke kak.") },
    async (phone) => {
      await phone.answered();
      await phone.customer("yang item masih ada?");
      await phone.saying("Harganya", 900);
      const event = "eager_end_of_turn";
      const text = "bu ini ditaruh di mana";
      phone.earSays({ message_type: "partial_transcript", text });
      await Bun.sleep(200);
      phone.earSays({ message_type: event, text });
      await Bun.sleep(200);
      phone.earSays({ message_type: "committed_transcript", text: "" });
      await phone.answered();
      expect(phone.asked.at(-1)?.turns.at(-1)).toContain("cut off after");
    }
  );
  scene(
    "a hmm is no goodbye",
    {
      model: (_q, _t, n) =>
        n === 1 ? HELLO : { tool: "hang_up", argsMs: 50, firstWord: 2_800 },
    },
    async (phone) => {
      await phone.answered();
      await phone.customer("udah kak matikan aja");
      await phone.answered(4_000);
      expect(phone.heard().join(" ")).toContain("Dadah!");
    }
  );
  scene(
    "the ear is lost before it was sure of what they said: it is answered",
    { model: says("Bisa kak.") },
    async (phone) => {
      await phone.answered(300);
      phone.earSays({
        message_type: "eager_end_of_turn",
        text: "yang item ada",
      });
      await Bun.sleep(60);
      phone.dropEar();
      await phone.saying("Bisa kak", 100, 8_000);
    }
  );
  scene(
    "the first request hangs: whoever says halo hears that somebody is there",
    {
      model: (_q, _t, n) =>
        n === 1 ? { text: "x", firstWord: 60_000 } : HELLO,
    },
    async (phone) => {
      await Bun.sleep(1_500);
      await phone.customer("Halo?");
      const after = phone.now();
      await phone.answered(300);
      expect(phone.waited(after)).toBeLessThan(3_200);
    }
  );
});

afterAll(() => {
  if (file) console.log(`The timelines are in ${file}`);
});
