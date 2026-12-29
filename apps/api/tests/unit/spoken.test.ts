import { describe, expect, test } from "bun:test";
import { Sentences, toSay, withoutCues } from "$pkg/voice/sentences";
import { asSpoken, inWords } from "$pkg/voice/spoken";

const say = (text: string) => asSpoken(text, "id");

test("figures in words", () => {
  const all: [number, string][] = [
    [0, "nol"],
    [11, "sebelas"],
    [18, "delapan belas"],
    [45, "empat puluh lima"],
    [100, "seratus"],
    [189_000, "seratus delapan puluh sembilan ribu"],
    [1_000, "seribu"],
    [1_100, "seribu seratus"],
    [2_026, "dua ribu dua puluh enam"],
    [1_250_000, "satu juta dua ratus lima puluh ribu"],
    [3_000_000_000, "tiga miliar"],
    [1.5, "satu koma lima"],
  ];
  for (const [value, words] of all) expect(inWords(value)).toBe(words);
});

describe("said the way people say it", () => {
  const WANTED: [string, string][] = [
    ["Harganya Rp150.000 kak.", "Harganya seratus lima puluh ribu kak."],
    ["Rp 1.250.000,- ya", "satu juta dua ratus lima puluh ribu ya"],
    ["Ongkirnya Rp500", "Ongkirnya lima ratus rupiah"],
    [
      "cuma 95rb, atau 1,5jt",
      "cuma sembilan puluh lima ribu, atau satu juta lima ratus ribu",
    ],
    ["100-150rb", "seratus ribu sampai seratus lima puluh ribu"],
    [
      "Buka jam 09.00-21.00 setiap hari.",
      "Buka jam sembilan pagi sampai jam sembilan malam setiap hari.",
    ],
    ["jam 10.30 pagi", "jam sepuluh tiga puluh pagi"],
    ["pukul 19:00 WIB", "jam tujuh malam WIB"],
    ["sampai 2-3 hari", "sampai dua sampai tiga hari"],
    ["diskon 10%", "diskon sepuluh persen"],
    [
      "Nomornya 0812-3456-7890.",
      "Nomornya kosong delapan satu dua, tiga empat lima enam, tujuh delapan sembilan kosong.",
    ],
    [
      "tanggal 29/12/2026",
      "tanggal dua puluh sembilan Desember dua ribu dua puluh enam",
    ],
    ["Jl. Mawar No. 5, Bandung", "Jalan Mawar nomor lima, Bandung"],
    ["pesan min. 3 pcs", "pesan minimal tiga pis"],
    ["beli 2x, yang ke-2 gratis", "beli dua kali, yang kedua gratis"],
    ["beratnya 1,5 kg", "beratnya satu koma lima kilo"],
    ["kaos, celana, dll.", "kaos, celana, dan lain-lain"],
    ["kode KL-02", "kode KL-kosong dua"],
    // However a price is written, it is that price.
    ["Rp1.5jt", "satu juta lima ratus ribu"],
    ["Rp1,250,000", "satu juta dua ratus lima puluh ribu"],
    ["Rp50-60rb", "lima puluh ribu sampai enam puluh ribu"],
    ["4,1 juta", "empat juta seratus ribu"],
    ["64,9rb", "enam puluh empat ribu sembilan ratus"],
    ["Rp100.000 - Rp150.000", "seratus ribu sampai seratus lima puluh ribu"],
    ["Rp189.000/potong", "seratus delapan puluh sembilan ribu per potong"],
    [
      "12.5% atau 10-20%",
      "dua belas koma lima persen atau sepuluh sampai dua puluh persen",
    ],
    ["Buka 09.00 - 21.00", "Buka jam sembilan pagi sampai jam sembilan malam"],
    ["jam 9.00-5.00 sore", "jam sembilan sampai jam lima sore"],
    // Which half of the day nobody told.
    ["jam 2.30", "jam dua tiga puluh"],
    [
      "+62 812-3456-7890",
      "kosong delapan satu dua, tiga empat lima enam, tujuh delapan sembilan kosong",
    ],
    ["021-5551234", "kosong dua satu, lima lima lima, satu dua tiga empat"],
    ["hotline 1500-123", "hotline satu lima kosong kosong, satu dua tiga"],
    ["05 Januari", "lima Januari"],
  ];
  test.each(WANTED)("%s", (text, wanted) => {
    expect(say(toSay(text))).toBe(wanted);
  });

  test("what is no figure is left alone, and so are other languages", () => {
    for (const text of [
      "Oh, yang item ya... ada kok, Kak.",
      "ukuran XL",
      "[chuckles] iya",
      "COD bisa",
      "5G",
      "v1.2.3",
      "10.30",
      "24/7",
      "SENJA10",
    ]) {
      expect(say(text)).toBe(text);
    }
    expect(asSpoken("It is 5 pm", "en")).toBe("It is 5 pm");
  });
});

const pieces = (text: string) => {
  const sentences = new Sentences(true);
  return [
    ...(text.match(/.{1,4}/gs) ?? []).flatMap((piece) => sentences.add(piece)),
    ...sentences.rest(),
  ].join(" | ");
};

describe("one melody for", () => {
  test.each([
    [
      "Halo kak, terima kasih sudah menelepon, ada yang bisa aku bantu?",
      "Halo kak, terima kasih sudah menelepon, ada yang bisa aku bantu?",
    ],
    [
      "Oh, yang item ya... bentar, aku cek dulu.",
      "Oh, yang item ya... bentar, aku cek dulu.",
    ],
    ["Ada kak 😊 Mau warna apa?", "Ada kak. Mau warna apa?"],
    [
      "Ada tiga warna:\n- Hitam\n- Putih\n- Navy\n\nMau yang mana kak?",
      "Ada tiga warna: Hitam, Putih, Navy | Mau yang mana kak?",
    ],
    [
      "Tokonya di Jl. Mawar No. 5, Kec. Coblong, Bandung.",
      "Tokonya di Jl. Mawar No. 5, Kec. Coblong, Bandung.",
    ],
    [
      "Yang item tinggal dua kak. Mau dipesan sekarang?",
      "Yang item tinggal dua kak. | Mau dipesan sekarang?",
    ],
    [
      "Kalau kakak pesannya hari ini sebelum jam tiga sore, besok pagi barangnya sudah aku kirim dari gudang.",
      "Kalau kakak pesannya hari ini sebelum jam tiga sore, | besok pagi barangnya sudah aku kirim dari gudang.",
    ],
  ])("%s", (text, wanted) => {
    expect(pieces(text)).toBe(wanted);
  });
});

test("nothing is said that nobody would say", () => {
  expect(toSay("*Kemeja* 😊 ada, [lihat](https://a.b/c) https://a.b")).toBe(
    "Kemeja ada, lihat"
  );
  expect(withoutCues("[chuckles] Iya, bener.")).toBe("Iya, bener.");
});

test("odd text is read in no time", () => {
  for (const piece of ["1.", "1-", "Rp", "0 ", "9", "1,", " - ", "jam "]) {
    const from = performance.now();
    say(toSay(piece.repeat(20_000)));
    expect(performance.now() - from).toBeLessThan(500);
  }
});
