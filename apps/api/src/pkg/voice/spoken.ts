/**
 * How figures are said. A voice reads "Rp150.000" and "09.00-21.00" its own way, and
 * most were not made for Indonesian. A figure that is not understood for sure is left
 * as it is: a voice may read it oddly, and never as another price. Other languages are
 * left to the voice.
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
    const [whole = "0", part = ""] = String(tidy(value)).split(".");
    return part
      ? `${inWords(Number(whole))} koma ${part.length > 2 ? digits(part) : inWords(Number(part))}`
      : inWords(Number(whole));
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
  if (value >= 1e15) return digits(String(value));
  const [size, name] = LARGE.find(([from]) => value >= from) as [
    number,
    string,
  ];
  return `${inWords(Math.floor(value / size))} ${name}${and(value % size)}`;
}

/** 4.1 million is 4100000, and not 4099999.9999999995. */
const tidy = (value: number) => Number(value.toFixed(4));

/** One by one, as a phone number is read. */
const digits = (text: string) =>
  [...text]
    .map((one) => (one === "0" ? "kosong" : (ONES[Number(one)] ?? "")))
    .filter(Boolean)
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

/**
 * "1.250.000", "1,250,000", "1.250.000,50", "1,5" and "1.5". Null for what may be
 * anything: "1.2.3".
 */
function numberOf(text: string): number | null {
  const marks = text.replace(/\d/g, "");
  if (!marks) return Number(text);
  const parts = text.split(/[.,]/);
  const [first = "", ...rest] = parts;
  const last = rest.at(-1) ?? "";
  const isGroup = (all: string[]) => all.every((one) => one.length === 3);
  const isSame = new Set(marks).size === 1;
  if (first.length > 3 || (rest.length > 1 && !isGroup(rest.slice(0, -1)))) {
    return null;
  }
  if (isSame && isGroup(rest) && Number(first) > 0) {
    return Number(parts.join(""));
  }
  // What is behind the last mark is a part of one, unless the marks say otherwise.
  const isDecimal =
    last.length < 3 || first === "0" || (!isSame && rest.length > 1);
  const isClear = rest.length === 1 || !isSame;
  if (
    !isDecimal ||
    !isClear ||
    marks.slice(0, -1).includes(marks.at(-1) ?? "")
  ) {
    return null;
  }
  return Number(`${parts.slice(0, -1).join("")}.${last}`);
}

const TIMES: Record<string, number> = {
  rb: 1e3,
  ribu: 1e3,
  k: 1e3,
  jt: 1e6,
  juta: 1e6,
  miliar: 1e9,
  milyar: 1e9,
};
const timesOf = (unit: string) => TIMES[unit.toLowerCase()] ?? 1;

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
  [/\bNo\.\s*(?=\d)/gi, "nomor "],
  [/\bBpk\.?(?=\s+\p{Lu})/gu, "Bapak"],
  [/\bdll\b\.?/gi, "dan lain-lain"],
  [/\bdsb\b\.?/gi, "dan sebagainya"],
  [/\bmin\.\s*(?=\d)/gi, "minimal "],
  [/\b(?:maks|max)\.\s*(?=\d)/gi, "maksimal "],
  [/\btgl\b\.?/gi, "tanggal"],
  [/\byg\b/gi, "yang"],
  [/\bdgn\b/gi, "dengan"],
  [/\butk\b/gi, "untuk"],
  [/\s&\s/g, " dan "],
];
/** As they are written: a "5G" is no weight, and "1 M" no length. */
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
  hr: "hari",
};

const NUMBER = String.raw`\d+(?:[.,]\d+)*`;
/** Neither the middle of a word, nor of a code or a longer figure. */
const FROM = String.raw`(?<![\w/]|[\p{L}\d][-.,]|\d\s-\s)`;
const TO = String.raw`(?![\w/]|[.,-]\d)`;
const RANGE = String.raw`\s*(?:-|–|—|s\/d|sampai)\s*`;
const UNIT = String.raw`(?:\s?(rb|ribu|k|jt|juta|miliar|milyar)\b)?`;
const DASH = String.raw`(?:,-|,00)?`;

const put = (
  text: string,
  pattern: string,
  how: (all: string, ...parts: string[]) => string,
  flags = "giu"
) =>
  text.replace(new RegExp(pattern, flags), (all: string, ...rest) =>
    how(all, ...rest.map((one) => (typeof one === "string" ? one : "")))
  );

// --- The clock -----------------------------------------------------------------------

type TClock = { hour: number; minute: number; isFull: boolean };
/** Null for what is no time. `isFull`: written with 24 hours in mind. */
function clockOf(hour: string, minute: string): TClock | null {
  const [h, m] = [Number(hour), Number(minute)];
  if (h > 24 || m > 59) return null;
  return { hour: h, minute: m, isFull: h > 12 || hour.startsWith("0") };
}
/** Nobody says "jam dua puluh satu", nor in which half of the day when it is not told. */
function saidClock({ hour, minute }: TClock, part: string, isFull: boolean) {
  const isMidnight = hour === 0 || hour === 24;
  const ours = isMidnight
    ? "malam"
    : hour < 11
      ? "pagi"
      : hour < 15
        ? "siang"
        : hour < 18
          ? "sore"
          : "malam";
  const said = isMidnight ? 12 : hour > 12 ? hour - 12 : hour;
  return [
    "jam",
    inWords(said),
    minute ? inWords(minute) : "",
    part || (isFull ? ours : ""),
  ]
    .filter(Boolean)
    .join(" ");
}

function withClocks(text: string): string {
  const CLOCK = String.raw`(\d{1,2})[.:](\d{2})`;
  const PART = String.raw`(?:\s+(pagi|siang|sore|malam)\b)?`;
  const JAM = String.raw`(?:\b(?:jam|pukul)\s+)`;
  let said = put(
    text,
    String.raw`(?:${JAM}|${FROM})${CLOCK}${PART}${RANGE}${JAM}?${CLOCK}${TO}${PART}`,
    (all, h1 = "", m1 = "", part1 = "", h2 = "", m2 = "", part2 = "") => {
      const [from, to] = [clockOf(h1, m1), clockOf(h2, m2)];
      if (!from || !to) return all;
      const isFull = (from.isFull || to.isFull) && !part1 && !part2;
      return `${saidClock(from, part1, isFull)} sampai ${saidClock(to, part2, isFull)}`;
    }
  );
  const one = (all: string, h = "", m = "", part = "") => {
    const clock = clockOf(h, m);
    return clock ? saidClock(clock, part, clock.isFull) : all;
  };
  said = put(said, String.raw`${JAM}${CLOCK}${TO}${PART}`, one);
  said = put(said, String.raw`${FROM}(\d{1,2}):(\d{2})${TO}${PART}`, one);
  // Alone, "10.30" may be anything.
  said = put(said, String.raw`${FROM}${CLOCK}(?=\s+WI(?:B|TA|T)\b)`, one);
  return put(
    said,
    String.raw`${JAM}(\d{1,2})${RANGE}${JAM}?(\d{1,2})${TO}${PART}`,
    (all, h1 = "", h2 = "", part = "") => {
      const [from, to] = [clockOf(h1, "0"), clockOf(h2, "0")];
      if (!from || !to) return all;
      const isFull = (from.isFull || to.isFull) && !part;
      return `${saidClock(from, "", isFull)} sampai ${saidClock(to, part, isFull)}`;
    }
  );
}

// --- Prices, and everything else ----------------------------------------------------------

function withPrices(text: string): string {
  const say = (value: number, isPrice: boolean) =>
    `${inWords(tidy(value))}${isPrice && value < 1000 ? " rupiah" : ""}`;
  // "Rp100.000 - Rp150.000", "50-60rb".
  let said = put(
    text,
    String.raw`(?:(\bRp\.?\s?)|${FROM})(${NUMBER})${UNIT}${DASH}${RANGE}(Rp\.?\s?)?(${NUMBER})${UNIT}${DASH}${TO}`,
    (all, rp1 = "", a = "", unit1 = "", rp2 = "", b = "", unit2 = "") => {
      const [from, to] = [numberOf(a), numberOf(b)];
      const isPrice = Boolean(rp1 || rp2);
      if (from === null || to === null) return all;
      if (!isPrice && !unit1 && !unit2) return all;
      const high = to * timesOf(unit2);
      // "50-60rb": what follows the second is meant for both.
      const low = from * timesOf(unit1 || (from < 1000 ? unit2 : ""));
      return high > low
        ? `${say(low, false)} sampai ${say(high, isPrice)}`
        : all;
    }
  );
  said = put(
    said,
    String.raw`\bRp\.?\s?(${NUMBER})${UNIT}${DASH}(?![\d]|[.,]\d)(?:\s?\/\s?(?=\p{L}))?`,
    (all, amount = "", unit = "") => {
      const value = numberOf(amount);
      if (value === null) return all;
      const isEach = all.trimEnd().endsWith("/");
      return `${say(value * timesOf(unit), true)}${isEach ? " per " : ""}`;
    }
  );
  return put(
    said,
    String.raw`${FROM}(${NUMBER})\s?(rb|ribu|k|jt|juta|miliar|milyar)\b(?:\s?\/\s?(?=\p{L}))?`,
    (all, amount = "", unit = "") => {
      const value = numberOf(amount);
      if (value === null) return all;
      const isEach = all.trimEnd().endsWith("/");
      return `${say(value * timesOf(unit), false)}${isEach ? " per " : ""}`;
    }
  );
}

function indonesian(text: string): string {
  let said = text;
  for (const [short, long] of SHORT) said = said.replace(short, long);
  // 29/12/2026, "05 Januari".
  said = put(
    said,
    String.raw`${FROM}(\d{1,2})[/-](\d{1,2})[/-](\d{4})${TO}`,
    (all, day = "", month = "", year = "") => {
      const name = MONTHS[Number(month) - 1];
      return name && Number(day) <= 31
        ? `${inWords(Number(day))} ${name} ${inWords(Number(year))}`
        : all;
    }
  );
  said = put(
    said,
    String.raw`${FROM}0(\d)(?=\s+(?:jan|feb|mar|apr|mei|jun|jul|agu|sep|okt|nov|des))`,
    (_all, day = "") => inWords(Number(day))
  );
  // Phone numbers first: a part of one is no price.
  said = said.replace(
    /(?<![\w.,])(?:\+\s?62|62|0)[\s.-]?8\d(?:[\s.-]?\d){6,11}(?![\w]|[.,]\d)/g,
    (all) => inGroups(all.replace(/\D/g, "").replace(/^62/, "0"))
  );
  said = said.replace(
    /(?<![\w.,])\(?0\d{2,3}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}(?![\w]|[.,-]\d)/g,
    (all) => inGroups(all.replace(/\D/g, ""), 3)
  );
  said = withClocks(said);
  said = withPrices(said);
  // Long rows of figures, and those that begin with a nought, are no amounts.
  said = said.replace(/(?<![\w.,/-])(?:\d{7,}|0\d+)(?![\w/-]|[.,]\d)/g, (all) =>
    inGroups(all, all.length > 4 ? 3 : 4)
  );
  // "INV/2026/12/001": figures of a code are said one by one.
  said = said.replace(/(?<=[\p{L}\d][/-])0\d+\b/gu, (all) => digits(all));
  said = put(said, String.raw`\bke-(\d+)\b`, (_all, count = "") =>
    count === "1" ? "pertama" : `ke${inWords(Number(count))}`
  );
  const amount = (all: string, text: string, unit = "") => {
    const value = numberOf(text);
    return value === null ? all : `${inWords(value)}${unit}`;
  };
  // "2-3 hari", "10-20%". "1500-123" is a number to call.
  said = put(
    said,
    String.raw`${FROM}(${NUMBER})${RANGE}(${NUMBER})(\s?%)?${TO}`,
    (all, a = "", b = "", percent = "") => {
      const [from, to] = [numberOf(a), numberOf(b)];
      if (from === null || to === null) return all;
      if (to > from) {
        return `${inWords(from)} sampai ${inWords(to)}${percent ? " persen" : ""}`;
      }
      return /^\d{3,}\s?-\s?\d{3,}$/.test(all)
        ? `${inGroups(a)}, ${inGroups(b)}`
        : all;
    }
  );
  said = put(said, String.raw`${FROM}(${NUMBER})\s?%`, (all, count = "") =>
    amount(all, count, " persen")
  );
  said = put(
    said,
    String.raw`${FROM}(${NUMBER})\s?x\s?(${NUMBER})(?!\d|[.,]\d)`,
    (all, a = "", b = "") => {
      const [one, other] = [numberOf(a), numberOf(b)];
      return one === null || other === null
        ? all
        : `${inWords(one)} kali ${inWords(other)}`;
    }
  );
  said = put(said, String.raw`${FROM}(\d+)\s?x\b`, (all, count = "") =>
    amount(all, count, " kali")
  );
  said = put(
    said,
    String.raw`(${FROM}(?:${NUMBER})|\p{L})\s?(${Object.keys(UNITS).join("|")})\b(?!\s?/)`,
    (all, count = "", unit = "") =>
      /\d/.test(count) ? amount(all, count, ` ${UNITS[unit]}`) : all,
    "gu"
  );
  said = put(said, String.raw`${FROM}(${NUMBER})${TO}`, (all, count = "") =>
    // "10.30" is a time, or a part of ten: nobody here knows.
    /^\d{1,2}\.\d\d$/.test(count) ? all : amount(all, count)
  );
  return said.replace(/\s+/g, " ").trim();
}

/** As it is said out loud in this language. */
export const asSpoken = (text: string, language: string): string =>
  language === "id" && /\d|&|\b(?:Jl|dll|yg|dgn|utk|tgl)\b/i.test(text)
    ? indonesian(text)
    : text;
