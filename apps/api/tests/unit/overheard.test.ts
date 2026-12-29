import { describe, expect, test } from "bun:test";
import {
  isAskingToWait,
  isFarewell,
  isHello,
  isNod,
  isNoise,
  isStopping,
  Listener,
} from "$pkg/voice/overheard";

/**
 * What people say while the AI speaks, and what a good listener makes of it: "passes"
 * (it goes on as if nothing was said), "after" (it ends its sentence and answers),
 * "stops" (at once).
 */

const HERE = ["id", "en"];
const does = (text: string) =>
  isNoise(text) || isNod(text, HERE)
    ? "passes"
    : isStopping(text, "normal", HERE)
      ? "stops"
      : "after";

const PASSES = `iya; iya kak; he eh; he-em; heem; oh gitu; oh iya; oke siap; iya bener kak;
  sip; sip kak; sip mantap; mantap; oke mantap kak; gapapa; ga papa kak; nggak apa-apa kak;
  gak masalah kak; udah; iya udah; udah paham; oh iya udah paham; oke paham; noted kak;
  oh oke deh; ya ampun; wah murah ya; iya dong; iya sih; lanjut aja; iya terus; yaudah;
  ya udah deh; asik; bagus deh; alhamdulillah; makasih; oke makasih kak; oalah; ooh gitu ya;
  oh ya?; hmmmm; mmmm; ehmm; haha; wkwk; hehe iya; aduh; nggak apa apa lanjut aja; iyaa; yes;
  okay right; terima kasih; wkwkwkwk`;
const AFTER = `besok; berapa; berapa kak; apa; siapa; mana; gimana; terus gimana; loh; kok; hah?`;
const STOPS = `nggak; bukan; bukan itu; salah kak; tunggu bentar; bentar kak; eh bentar; stop dulu;
  cukup; udah cukup kak; berhenti dulu; diem dulu; dengerin dulu; sabar dulu kak;
  eh kak mau nanya; loh kok mahal; kemahalan kak; kok gitu sih; matiin aja; matikan aja;
  ga jadi; nggak jadi kak; maksudnya gimana; ongkirnya berapa; apa kak nggak kedengeran;
  putus putus kak suaranya; halo; kak halo; gak denger; wait; no`;
const each = (all: string) => all.split(";").map((one) => one.trim());

describe("while it speaks", () => {
  test.each(each(PASSES))("it goes on for: %s", (text) => {
    expect(does(text)).toBe("passes");
  });
  test.each(each(AFTER))("it ends its sentence first for: %s", (text) => {
    expect(does(text)).toBe("after");
  });
  test.each(each(STOPS))("it stops for: %s", (text) => {
    expect(does(text)).toBe("stops");
  });

  test("as the owner wants it", () => {
    expect(isStopping("besok", "easily", HERE)).toBe(true);
    expect(isStopping("tunggu dulu kak", "never", HERE)).toBe(false);
    expect(isStopping("[music]", "easily", HERE)).toBe(false);
  });

  test("a word of another language does not mean something else in this one", () => {
    // "tak" is a yes in Poland and a no in Malaysia; "para" is no "stop" here.
    expect(isNod("tak", HERE)).toBe(false);
    expect(isNod("tak", ["pl"])).toBe(true);
    expect(isStopping("para", "normal", HERE)).toBe(false);
    expect(isStopping("para", "normal", ["es"])).toBe(true);
    expect(isNoise("ありがとう")).toBe(false);
    expect(isNoise("… (laughs) hmm")).toBe(true);
  });
});

test("hello, goodbye, and wait", () => {
  expect(["Halo?", "halo kak", "Assalamualaikum"].every(isHello)).toBe(true);
  expect(isHello("halo mau tanya")).toBe(false);
  expect(isFarewell("oke makasih ya kak dadah", HERE)).toBe(true);
  expect(isFarewell("eh satu lagi kak", HERE)).toBe(false);
  expect(isAskingToWait("tunggu bentar ya")).toBe(true);
  expect(isAskingToWait("berapa harganya")).toBe(false);
});

describe("its own voice, come back from a speaker", () => {
  let saying = "";
  const listener = () => new Listener(() => saying);

  test("is nothing they said", () => {
    saying = "yang biru tinggal dua kak harganya seratus";
    const ear = listener();
    expect(ear.part("biru tinggal")).toBe("");
    // Misheard on the way back.
    expect(ear.part("biru tinggal dus kak")).toBe("");
    expect(ear.whole("biru tinggal dus kak.")).toBe("");
  });

  test("is taken off the front of what they say after it", () => {
    saying = "yang biru tinggal dua kak";
    const ear = listener();
    ear.part("Yang biru tinggal dua");
    saying = "";
    expect(ear.whole("Yang biru tinggal dua, kak. Oh, kalau yang hitam?")).toBe(
      "kak. Oh, kalau yang hitam?"
    );
  });

  test("is not an answer in the same words", () => {
    saying = "mau yang item atau yang putih kak";
    const ear = listener();
    // By the time they say it, that was said long ago.
    saying = "";
    expect(ear.part("yang")).toBe("yang");
    expect(ear.whole("yang item dua aja")).toBe("yang item dua aja");
    // Nor is one word of it that they use themselves.
    saying = "harganya seratus ribu";
    expect(listener().whole("kalau yang hitam harganya berapa")).toBe(
      "kalau yang hitam harganya berapa"
    );
  });
});
