import type { TCallInterrupt } from "@palaloe/contracts";

/**
 * What to make of a sound while the AI speaks. People say "iya" and "hmm" to show
 * they listen, cough, and stand in shops with a radio on; a phone on speaker hears
 * the AI itself. None of that is a reason to stop talking, and stopping for it is
 * what makes a call feel broken.
 */

const list = (...lines: string[]) =>
  new Set(lines.flatMap((line) => line.split(" ")));

/** They think, laugh, or make a noise. It never asks for an answer. */
const FILLERS = list(
  "hm mm m mhm uh um uhm em ehm eh eheh ehem ah oh oh ng ngg e er erm",
  "aduh haduh duh wkwk haha hehe hihi heh"
);
/** However long somebody makes them: "hmmmm", "eeee", "wkwkwkwk", "hahaha". */
const isLaugh = (word: string) =>
  /^(?:(?:ha|he|hi|wk|xi|ah)+[hkw]?)$/.test(word);
/** "iyaa" and "hmmm" are "iya" and "hm". */
const short = (word: string) => word.replace(/(.)\1+/gu, "$1");
const isFiller = (word: string) =>
  FILLERS.has(word) ||
  FILLERS.has(short(word)) ||
  (word.length > 3 && isLaugh(word));

/**
 * They follow. While it speaks that is all they mean by it. By language, as a word of
 * one is another word in the next: "tak" is a yes in Poland and a no in Malaysia.
 */
const NODS: Record<string, Set<string>> = {
  id: list(
    "iya ya iyah yoi yo yok oke ok okay okey okeh oce baik siap sip betul bener benar",
    "he heeh hem hee hooh ho gitu begitu lanjut terus wah wow kak mas mbak pak bu bang bro min sis",
    "mantap mantep paham ngerti mengerti jelas noted asik asyik bagus keren alhamdulillah",
    "syukurlah oalah udah sudah dah deh dong sih lah aja saja nih tuh makasih thanks",
    "trims suwun pasti setuju murah ampun yaudah gapapa gpp silakan silahkan monggo"
  ),
  en: list(
    "yes yeah yep yup right sure alright uh-huh huh mhm good great fine go on i see",
    "ok okay cool nice perfect thanks gotcha understood exactly true wow"
  ),
  ms: list("ya baik betul okey faham boleh ok terima kasih lah"),
  es: list("si sí claro vale bueno bien ya ok ajá perfecto gracias"),
  pt: list("sim certo claro bom bem ok tá isso perfeito obrigado obrigada"),
  fr: list("oui voilà voila d'accord bien ok ouais merci"),
  de: list("ja genau stimmt okay ok gut klar danke"),
  it: list("sì si certo va bene ok esatto grazie"),
  nl: list("ja oké ok goed precies prima bedankt"),
  pl: list("tak dobrze okej ok jasne dzięki"),
  tr: list("evet tamam peki olur"),
  fil: list("oo opo sige okay ok"),
  hi: list("हाँ हां जी अच्छा ठीक haan accha ji thik"),
};
/** Said together they agree, though a word of them alone would not. */
const AGREEING = [
  /\b(?:ng?gak|enggak|ngga|ga|gak|tidak|tak) (?:apa apa|papa|apapa|masalah|usah buru buru)\b/g,
  /\bterima kasih\b/g,
  /\bya (?:u|s)dah\b/g,
  /\bno (?:problem|worries)\b/g,
];

/** One of these is enough to stop it at once. */
const STOPS: Record<string, Set<string>> = {
  id: list(
    "stop tunggu tungguin bentar sebentar bentaran ntar halo hallo hello hey hei",
    "cancel batal batalin matikan matiin tutup salah bukan nggak enggak ngga gak ga",
    "tidak jangan cukup berhenti diem diam dengerin dengar sabar kemahalan mahal"
  ),
  en: list("stop wait hold cancel no nope hello hey enough wrong quiet"),
  ms: list("tunggu sekejap berhenti tak tidak bukan jangan salah helo"),
  es: list("espera para no hola basta"),
  pt: list("espera para não olá pare chega"),
  fr: list("attendez attends non stop allô arrêtez"),
  de: list("warte moment nein stopp hallo halt"),
  it: list("aspetta no pronto basta ferma"),
  nl: list("wacht nee stop hallo ho"),
};
/** "Kok gitu?" is no "gitu". */
const OBJECTING = /\b(?:kok|loh|lho) (?:gitu|begitu|bisa|lama)\b/;

/** They are leaving, and mean no more by it. */
const FAREWELLS = list(
  "makasih terima kasih thanks thank you thankyou dadah dah bye goodbye babay",
  "assalamualaikum waalaikumsalam wassalam wassalamualaikum sama-sama sama sampai",
  "jumpa nanti see later selamat pagi siang sore malam trims suwun",
  "adiós gracias tchau obrigado obrigada merci revoir au tschüss danke ciao grazie"
);
/** The first thing people say into a phone. */
const HELLOS = list(
  "halo hallo helo hello hai hi hey hei hola olá alo allo allô pronto",
  "assalamualaikum selamat pagi siang sore malam good morning afternoon evening",
  "kak mas mbak min"
);

/** Ears write noises down in brackets: "(cough)", "[music]". */
export const wordsOf = (text: string): string[] =>
  text
    .replace(/[([*][^)\]*]*[)\]*]/g, " ")
    .toLowerCase()
    .normalize("NFC")
    .match(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu) ?? [];

/** Both of what is spoken on this call and of what everyone knows. */
const isOneOf = (
  sets: Record<string, Set<string>>,
  word: string,
  languages: readonly string[]
) =>
  [...languages, "en"].some(
    (language) =>
      sets[language]?.has(word) === true ||
      sets[language]?.has(short(word)) === true
  );

/** Nothing anybody said: a cough, a "hmm", a radio with no words in it. */
export const isNoise = (text: string) => wordsOf(text).every(isFiller);

export function isNod(text: string, languages: readonly string[]): boolean {
  let left = wordsOf(text).join(" ").replace(/-/g, " ");
  if (OBJECTING.test(left)) return false;
  for (const phrase of AGREEING) left = left.replace(phrase, " ");
  return left
    .split(" ")
    .filter(Boolean)
    .every((word) => isFiller(word) || isOneOf(NODS, word, languages));
}

export const isFarewell = (text: string, languages: readonly string[]) =>
  wordsOf(text).every(
    (word) =>
      FAREWELLS.has(word) || isFiller(word) || isOneOf(NODS, word, languages)
  );

export const isHello = (text: string) => {
  const words = wordsOf(text);
  return words.length > 0 && words.every((word) => HELLOS.has(word));
};

/** "Tunggu bentar ya": they will be back, and nobody needs to ask. */
export const isAskingToWait = (text: string) =>
  /\b(?:tunggu|tungguin|bentar|sebentar|sekejap|wait|hold on|moment|minute|second|espera|attendez|warte|aspetta|wacht)\b/i.test(
    text
  );

const DIGITS: Record<string, string> = Object.fromEntries(
  [
    "kosong nol zero oh",
    "satu one",
    "dua two",
    "tiga three",
    "empat four",
    "lima five",
    "enam six",
    "tujuh seven",
    "delapan lapan eight",
    "sembilan nine",
  ].flatMap((names, digit) =>
    names.split(" ").map((name) => [name, String(digit)])
  )
);
/** Nobody has a shorter number than this. */
const PHONE = 10;

/** The first part of a phone number: people breathe in the middle of one. */
export function isHalfANumber(text: string): boolean {
  let digits = "";
  for (const word of wordsOf(text)) {
    const read = DIGITS[word] ?? (/^\d+$/.test(word) ? word : null);
    digits = read === null ? "" : digits + read;
  }
  return (
    /^(?:08|628|8)\d*$/.test(digits) &&
    digits.length > 2 &&
    digits.length < PHONE
  );
}

/**
 * Whether these words, spoken over it, are meant to stop it. They may be the
 * beginning of more: asked again with every word that comes.
 */
export function isStopping(
  text: string,
  how: TCallInterrupt,
  languages: readonly string[]
): boolean {
  if (how === "never" || isNod(text, languages)) return false;
  const said = wordsOf(text).filter((word) => !isFiller(word));
  if (how === "easily") return said.length > 0;
  if (OBJECTING.test(said.join(" "))) return true;
  if (said.some((word) => isOneOf(STOPS, word, languages))) return true;
  return (
    said.filter((word) => !isOneOf(NODS, word, languages)).length >= 2 ||
    said.length >= 4
  );
}

// --- Its own voice, come back ------------------------------------------------------

/**
 * A word comes back through their phone, and is written down, within this long of
 * being said. Someone who answers with the same word needs longer: they have to hear
 * it, think, and say it.
 */
export const ECHO_MS = 1_300;
/** Of speech, one word: what an utterance nobody followed was as long as. */
const WORD_MS = 330;

/** Misheard on the way back, it is still the same word. */
function isLike(one: string, other: string): boolean {
  if (one === other) return true;
  const longest = Math.max(one.length, other.length);
  if (longest < 4 || Math.abs(one.length - other.length) > 1) return false;
  let same = 0;
  while (same < longest && one[same] === other[same]) same++;
  let end = 0;
  while (
    end < Math.min(one.length, other.length) - same &&
    one.at(-1 - end) === other.at(-1 - end)
  ) {
    end++;
  }
  return longest - same - end <= 1;
}

/**
 * Takes the AI's own words out of what the ear writes down. Each word is judged when
 * it first appears, by what the AI was saying just then: the same words said a moment
 * later are an answer ("Yang item atau yang putih?" "Yang item.").
 */
export class Listener {
  /** Of the words so far: whether they are its own. */
  private own: boolean[] = [];

  /** `spoken`: what it said in the last so many ms. */
  constructor(private readonly spoken: (ms: number) => string) {}

  /** Theirs of the words so far. */
  part(text: string): string {
    const words = wordsOf(text);
    this.judge(words, ECHO_MS);
    return this.theirs(text, words);
  }

  /** Theirs of all of it, once they are done. */
  whole(text: string): string {
    const words = wordsOf(text);
    // Nobody told us of the words as they came.
    const isNew = this.own.length === 0;
    this.judge(words, ECHO_MS + (isNew ? words.length * WORD_MS : 0));
    const theirs = this.theirs(text, words);
    this.own = [];
    return theirs;
  }

  private judge(words: string[], ms: number) {
    this.own.length = Math.min(this.own.length, words.length);
    if (this.own.length === words.length) return;
    const spoken = wordsOf(this.spoken(ms));
    for (const word of words.slice(this.own.length)) {
      this.own.push(spoken.some((one) => isLike(one, word)));
    }
  }

  private theirs(text: string, words: string[]): string {
    const count = this.own.filter(Boolean).length;
    if (count >= 2 && count >= Math.ceil(words.length * 0.7)) return "";
    // The ear may write its own voice down before theirs, in one go.
    let first = this.own.indexOf(false);
    // A word both of them use is theirs when it is one of a few.
    if (first < 3) first = 0;
    if (first === 0) return text;
    let at = 0;
    const small = text.toLowerCase();
    for (const word of words.slice(0, first)) {
      at = small.indexOf(word, at) + word.length;
    }
    return text.slice(at).replace(/^[\s.,!?…;:]+/, "");
  }
}
