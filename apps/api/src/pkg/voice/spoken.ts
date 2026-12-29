/**
 * How figures are said. A voice reads "Rp150.000" and "09.00-21.00" its own way, and
 * most were not made for Indonesian. Other languages are left to the voice.
 */

const ONES =
  "nol satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas".split(
    " "
  );
const LARGE: [size: number, name: string][] = [
  [1e12, "triliun"],
  [1e9, "miliar"],
  [1e6, "juta"],
];

export function inWords(value: number): string {
  if (!Number.isFinite(value) || value < 0) return String(value);
  if (!Number.isInteger(value)) {
    const [whole = "0", part = ""] = String(value).split(".");
    return `${inWords(Number(whole))} koma ${digits(part)}`;
  }
  if (value < 12) return ONES[value] as string;
  if (value < 20) return `${ONES[value - 10]} belas`;
  const and = (rest: number) => (rest ? ` ${inWords(rest)}` : "");
  if (value < 100) {
    return `${ONES[Math.floor(value / 10)]} puluh${and(value % 10)}`;
  }
  if (value < 200) return `seratus${and(value - 100)}`;
  if (value < 1000) {
    return `${ONES[Math.floor(value / 100)]} ratus${and(value % 100)}`;
  }
  if (value < 2000) return `seribu${and(value - 1000)}`;
  if (value < 1e6) {
    return `${inWords(Math.floor(value / 1000))} ribu${and(value % 1000)}`;
  }
  const [size, name] = LARGE.find(([from]) => value >= from) as [
    number,
    string,
  ];
  if (value >= 1e15) return digits(String(value));
  return `${inWords(Math.floor(value / size))} ${name}${and(value % size)}`;
}

/** One by one, as a phone number is read. */
const digits = (text: string) =>
  [...text]
    .map((one) => (one === "0" ? "kosong" : (ONES[Number(one)] ?? "")))
    .join(" ");
/** In groups, with a breath between them. */
function inGroups(text: string, size = 4): string {
  const groups = text.match(new RegExp(`\\d{1,${size}}`, "g")) ?? [];
  // One left over is said with the ones before it.
  const last = groups.at(-1);
  if (groups.length > 1 && last && last.length < 2) {
    groups.splice(-2, 2, `${groups.at(-2)}${last}`);
  }
  return groups.map(digits).join(", ");
}

const TIMES: Record<string, number> = {
  rb: 1e3,
  ribu: 1e3,
  k: 1e3,
  jt: 1e6,
  juta: 1e6,
  m: 1e9,
  miliar: 1e9,
};
/** "1.250.000", "1,5": a full stop groups, a comma is a decimal. */
const numberOf = (text: string) =>
  Number(text.replace(/\.(?=\d{3})/g, "").replace(",", "."));

/** The part of the day comes with it: nobody says "jam dua puluh satu". */
function clock(hour: number, minute: number): { time: string; part: string } {
  const part =
    hour < 11 ? "pagi" : hour < 15 ? "siang" : hour < 18 ? "sore" : "malam";
  const said = hour === 0 || hour === 24 ? 12 : hour > 12 ? hour - 12 : hour;
  return {
    time: `${inWords(said)}${minute ? ` ${inWords(minute)}` : ""}`,
    part: hour === 0 || hour === 24 ? "malam" : part,
  };
}
const isClock = (hour: string, minute: string) =>
  Number(hour) <= 24 && Number(minute) < 60;

const MONTHS =
  "Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember".split(
    " "
  );

const SHORT: [RegExp, string][] = [
  [/\b(?:Jl|Jln)\.?(?=\s+\p{Lu})/gu, "Jalan"],
  [/\bGg\.?(?=\s+\p{Lu})/gu, "Gang"],
  [/\bKec\.(?=\s)/g, "Kecamatan"],
  [/\bKel\.(?=\s)/g, "Kelurahan"],
  [/\bKab\.(?=\s)/g, "Kabupaten"],
  [/\bNo\.?\s*(?=\d)/gi, "nomor "],
  [/\bBpk\.?(?=\s+\p{Lu})/gu, "Bapak"],
  [/\bdll\b\.?/gi, "dan lain-lain"],
  [/\bdsb\b\.?/gi, "dan sebagainya"],
  [/\bmin\.\s*(?=\d)/gi, "minimal "],
  [/\b(?:maks|max)\.\s*(?=\d)/gi, "maksimal "],
  [/\btgl\b\.?/gi, "tanggal"],
  [/\byg\b/gi, "yang"],
  [/\bdgn\b/gi, "dengan"],
  [/\butk\b/gi, "untuk"],
  [/\bhr\b/gi, "hari"],
  [/\s&\s/g, " dan "],
];
const UNITS: Record<string, string> = {
  kg: "kilo",
  gr: "gram",
  g: "gram",
  cm: "senti",
  mm: "mili",
  m: "meter",
  km: "kilometer",
  ml: "mili",
  l: "liter",
  pcs: "pis",
  thn: "tahun",
  bln: "bulan",
  mnt: "menit",
};

const NUMBER = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?`;
const RANGE = String.raw`\s*(?:-|–|—|s\/d|sd\.?|sampai)\s*`;
const CLOCK = String.raw`(\d{1,2})[.:](\d{2})(?![\d.,]*\d)`;
const replaceAll = (
  text: string,
  pattern: string,
  how: (...parts: string[]) => string,
  flags = "gi"
) => text.replace(new RegExp(pattern, flags), (...all) => how(...all));

function indonesian(text: string): string {
  let said = text;
  for (const [short, long] of SHORT) said = said.replace(short, long);
  // 29/12/2026
  said = replaceAll(
    said,
    String.raw`\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b`,
    (all, day = "", month = "", year = "") =>
      MONTHS[Number(month) - 1]
        ? `${inWords(Number(day))} ${MONTHS[Number(month) - 1]} ${inWords(Number(year))}`
        : all
  );
  // 09.00-21.00, with or without "jam" in front.
  said = replaceAll(
    said,
    String.raw`(?:\b(?:jam|pukul)\s+)?\b${CLOCK}${RANGE}(?:(?:jam|pukul)\s+)?${CLOCK}`,
    (all, h1 = "", m1 = "", h2 = "", m2 = "") => {
      if (!isClock(h1, m1) || !isClock(h2, m2)) return all;
      const from = clock(Number(h1), Number(m1));
      const to = clock(Number(h2), Number(m2));
      return `jam ${from.time} ${from.part} sampai jam ${to.time} ${to.part}`;
    }
  );
  // "jam 21.00", "21:00", "21.00 WIB". Alone, "10.30" may be anything.
  const oneClock = (all: string, before = "", h = "", m = "", part = "") => {
    if (!isClock(h, m)) return all;
    const { time, part: ours } = clock(Number(h), Number(m));
    return `${before || "jam "}${time} ${part || ours}`;
  };
  const PART = String.raw`(?:\s+(pagi|siang|sore|malam))?`;
  said = replaceAll(
    said,
    String.raw`\b((?:jam|pukul)\s+)${CLOCK}${PART}`,
    oneClock
  );
  said = replaceAll(said, String.raw`\b()(\d{1,2}):(\d{2})\b${PART}`, oneClock);
  said = replaceAll(
    said,
    String.raw`\b()${CLOCK}()(?=\s+WI(?:B|TA|T)\b)`,
    oneClock
  );
  // Prices, and "150rb".
  said = replaceAll(
    said,
    String.raw`\bRp\.?\s?(${NUMBER})(?:\s?(rb|ribu|k|jt|juta|miliar|m)\b)?(?:,-)?`,
    (_all, amount = "", unit = "") => {
      const value = numberOf(amount) * (TIMES[unit.toLowerCase()] ?? 1);
      return `${inWords(value)}${value < 1000 ? " rupiah" : ""}`;
    }
  );
  said = replaceAll(
    said,
    String.raw`\b(${NUMBER})${RANGE}(${NUMBER})\s?(rb|ribu|k|jt|juta)\b`,
    (_all, from = "", to = "", unit = "") => {
      const times = TIMES[unit.toLowerCase()] ?? 1;
      return `${inWords(numberOf(from) * times)} sampai ${inWords(numberOf(to) * times)}`;
    }
  );
  said = replaceAll(
    said,
    String.raw`\b(${NUMBER})\s?(rb|ribu|k|jt|juta)\b`,
    (_all, amount = "", unit = "") =>
      inWords(numberOf(amount) * (TIMES[unit.toLowerCase()] ?? 1))
  );
  // Phone numbers, and other long rows of figures.
  said = said.replace(
    /(?<![\w.])(?:\+?62|0)8\d(?:[\s-]?\d){6,11}(?!\w)/g,
    (all) => inGroups(all.replace(/\D/g, "").replace(/^62/, "0"))
  );
  said = said.replace(/(?<![\w.,])\d{7,}(?![\w,]|\.\d)/g, (all) =>
    inGroups(all, 3)
  );
  // "A-102", "INV/2026/12/001": figures of a code are said one by one.
  said = said.replace(/(?<=[\p{L}\d][/-])0\d+\b/gu, (all) => digits(all));
  said = replaceAll(said, String.raw`\bke-(\d+)\b`, (_all, count = "") =>
    count === "1" ? "pertama" : `ke${inWords(Number(count))}`
  );
  said = replaceAll(
    said,
    String.raw`(?<![\w/-])(${NUMBER})${RANGE}(${NUMBER})(?![\w/-]|\s*%)`,
    (_all, from = "", to = "") =>
      `${inWords(numberOf(from))} sampai ${inWords(numberOf(to))}`
  );
  said = replaceAll(
    said,
    String.raw`(?<![\w/])(${NUMBER})\s?%`,
    (_all, count = "") => `${inWords(numberOf(count))} persen`
  );
  said = replaceAll(
    said,
    String.raw`(?<![\w/])(\d+)\s?x\b`,
    (_all, count = "") => `${inWords(Number(count))} kali`
  );
  said = replaceAll(
    said,
    String.raw`(?<![\w/])(${NUMBER})\s?(${Object.keys(UNITS).join("|")})\b`,
    (_all, count = "", unit = "") =>
      `${inWords(numberOf(count))} ${UNITS[unit.toLowerCase()]}`
  );
  said = replaceAll(
    said,
    String.raw`(?<![\w/.-])(${NUMBER})(?![\w/]|-\d)`,
    (_all, count = "") => inWords(numberOf(count))
  );
  return said.replace(/\s+/g, " ").trim();
}

/** As it is said out loud in this language. */
export const asSpoken = (text: string, language: string): string =>
  language === "id" && /\d|&|\b(?:Jl|dll|yg|dgn|utk|tgl)\b/i.test(text)
    ? indonesian(text)
    : text;
