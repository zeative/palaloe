/** Text that is still being written, as sentences to say. */

/** Shorter ones are said together with the next. */
const SHORTEST = 10;
/** A full stop that ends a word and no sentence: "no. 5", "Jl. Mawar". */
const SHORT_FOR = /\b(no|jl|dr|mr|mrs|ms|st|rp|hal|tgl|kec|kab|approx)\.$/i;
const LONGEST = 240;
const END = /[.!?…]+["'”’)\]]*(?=\s)|\n+/g;

export class Sentences {
  private kept = "";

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
    while (this.kept.length > LONGEST) {
      const at = this.kept.lastIndexOf(" ", LONGEST);
      const cut = at > 0 ? at : LONGEST;
      done.push(this.kept.slice(0, cut));
      this.kept = this.kept.slice(cut);
    }
    return done.map(toSay).filter(Boolean);
  }

  /** What is left, once nothing follows. */
  rest(): string[] {
    const left = toSay(this.kept);
    this.kept = "";
    return left ? [left] : [];
  }
}

/** Without what a voice would read out loud: stars, links, little pictures. */
export const toSay = (text: string) =>
  text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`~|]+/g, "")
    .replace(/\p{Extended_Pictographic}|\u200D|\uFE0F/gu, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
