/**
 * Text that is still being written, in pieces to say. A voice puts one melody over
 * what it is given in one go, so that is whole sentences. Only a first one that goes on
 * and on is begun before its end, at a place where people breathe.
 */

/** Shorter ones are said together with the next. */
const SHORTEST = 10;
/** A full stop that ends a word and no sentence: "no. 5", "Jl. Mawar". */
const SHORT_FOR =
  /(?:^|\s)(?:no|jl|jln|gg|blok|kav|rt|rw|kel|kec|kab|prov|telp|tlp|bpk|sdr|dr|drs|ir|hj?|pt|cv|tb|rp|min|maks?|max|hal|tgl|a\.n|u\.p|mr|mrs|ms|st|approx)\.$/i;
const LONGEST = 240;
/** Of a first sentence longer than this, a clause is worth beginning with. */
const FIRST_MOST = 70;
const CLAUSE = 35;
/** "..." is a breath in the middle, unless a new sentence begins after it. */
const END =
  /(?:\.{3}|…)["'”’)\]]*(?=\s+["“([]?\p{Lu})|(?<!\.)(?:\.(?!\.)|[!?])[!?]*["'”’)\]]*(?=\s)|\n\s*\n/gu;
const CLAUSES = /[,;:](?=\s)|(?:\.{3}|…)(?=\s)/g;

export class Sentences {
  private kept = "";

  /** `isFirst`: nothing is being said yet, so a part of a long one will do. */
  constructor(private isFirst = false) {}

  /** Those that are done now. */
  add(piece: string): string[] {
    this.kept += piece;
    const done: string[] = [];
    let from = 0;
    for (const { index, 0: end } of this.kept.matchAll(END)) {
      const to = index + end.length;
      const sentence = this.kept.slice(from, to).trim();
      if (sentence.length < SHORTEST || SHORT_FOR.test(sentence)) continue;
      done.push(this.kept.slice(from, to));
      from = to;
    }
    this.kept = this.kept.slice(from);
    if (this.isFirst && done.length === 0 && this.kept.length > FIRST_MOST) {
      const cut = this.lastClause();
      if (cut) done.push(this.cut(cut));
    }
    if (done.length > 0) this.isFirst = false;
    while (this.kept.length > LONGEST) {
      const space = this.kept.lastIndexOf(" ", LONGEST);
      done.push(this.cut(this.lastClause() ?? (space > 0 ? space : LONGEST)));
    }
    return done.map(toSay).filter(Boolean);
  }

  /** What is left, once nothing follows. */
  rest(): string[] {
    const left = toSay(this.kept);
    this.kept = "";
    return left ? [left] : [];
  }

  /** Where the last clause that is long enough ends. */
  private lastClause(): number | undefined {
    return [...this.kept.matchAll(CLAUSES)]
      .map(({ index, 0: mark }) => index + mark.length)
      .findLast((at) => at >= CLAUSE && at <= LONGEST);
  }

  private cut(at: number): string {
    const piece = this.kept.slice(0, at);
    this.kept = this.kept.slice(at);
    return piece;
  }
}

const EMOJI =
  /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u200D\uFE0F\u{1F3FB}-\u{1F3FF}])+/u
    .source;
const EMOJIS = new RegExp(EMOJI, "gu");
const EMOJI_AS_END = new RegExp(
  `([\\p{L}\\p{N}])\\s*${EMOJI}\\s*(?=\\p{Lu}|$)`,
  "gu"
);

/**
 * Without what a voice would read out loud: stars, links, little pictures. What was a
 * pause on paper stays one.
 */
export const toSay = (text: string) =>
  text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`~|]+/g, "")
    // "Ada kak 😊 Mau warna apa?" was two sentences.
    .replace(EMOJI_AS_END, "$1. ")
    .replace(EMOJIS, "")
    .replace(/["“”„]/g, "")
    // A dash is a breath, but between two figures it is "until".
    .replace(/(?<!\d)[ \t]+[—–-][ \t]+|[ \t]+[—–-][ \t]+(?!\d|Rp)/g, ", ")
    // A list is said with commas.
    .replace(/^\s*(?:[-•]|\d+[.)])\s+/gm, "")
    .replace(/([\p{L}\p{N}])[ \t]*\n+[ \t]*(?=\S)/gu, "$1, ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();

/** A cue for how to say it, "[chuckles]", for a voice that can. */
const CUES = /\[[^\]\n]{1,40}\]\s*/g;
export const withoutCues = (text: string) =>
  text.replace(CUES, "").replace(/\s+/g, " ").trim();
