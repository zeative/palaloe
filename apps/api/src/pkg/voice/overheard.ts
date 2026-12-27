import type { TCallInterrupt } from "@palaloe/contracts";

/**
 * What to make of a sound while the AI speaks. People say "iya" and "hmm" to show
 * they listen, cough, and stand in shops with a radio on; a phone on speaker hears
 * the AI itself. None of that is a reason to stop talking, and stopping for it is
 * what makes a call feel broken.
 */

/** They think, or make a noise. It never asks for an answer. */
const FILLERS = new Set(
  "hm hmm hmmm mm mmm mhm uh um uhm em emm ehm eh ehem ah oh ooh ng ngg eee e er erm".split(
    " "
  )
);

/** They follow. While it speaks that is all they mean by it. */
const NODS = new Set(
  [
    "iya ya yaa iyaa yoi yo oke ok okay okey okeh oce baik siap sip betul bener benar heeh he hee hooh ho oh gitu begitu lanjut terus wah kak mas mbak pak bu bang bro min",
    "yes yeah yep yup right sure alright uh-huh huh mhm good great fine go on i see",
    "si claro vale sim certo oui voila ja genau stimmt okej tak da haan accha ji",
  ]
    .join(" ")
    .split(" ")
);

/** One of these is enough to stop it at once. */
const STOPS = new Set(
  "stop tunggu bentar sebentar bentaran halo hallo hello hey wait hold cancel batal matikan tutup salah bukan nggak enggak ngga gak ga tidak jangan no nope espera para warte arrete".split(
    " "
  )
);

/** Ears write noises down in brackets: "(cough)", "[music]". */
const words = (text: string): string[] =>
  text
    .replace(/[([*][^)\]*]*[)\]*]/g, " ")
    .toLowerCase()
    .normalize("NFC")
    .match(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu) ?? [];

/** Nothing anybody said: a cough, a "hmm", a radio with no words in it. */
export const isNoise = (text: string) =>
  words(text).every((word) => FILLERS.has(word));

export const isNod = (text: string) =>
  words(text).every((word) => FILLERS.has(word) || NODS.has(word));

/** Enough in a row of what it is saying itself: its own voice, come back. */
export const isEcho = (text: string, saying: string) =>
  isIn(words(text), words(saying));

/**
 * Most of these words, close together. On its way back through a phone some are
 * misheard, and some are lost.
 */
function isIn(heard: string[], own: string[]): boolean {
  if (heard.length < 2) return false;
  const wide = Math.ceil(heard.length * 1.5);
  const enough = Math.max(2, Math.ceil(heard.length * 0.7));
  for (let from = 0; from < own.length; from++) {
    const near = own.slice(from, from + wide);
    let matched = 0;
    for (const word of heard) {
      const at = near.indexOf(word);
      if (at < 0) continue;
      near.splice(at, 1);
      matched++;
    }
    if (matched >= enough) return true;
  }
  return false;
}

/** What they said themselves, where the ear wrote its own voice down before it. */
export function withoutEcho(text: string, saying: string): string {
  const heard = words(text);
  const own = words(saying);
  let echoed = heard.length;
  // Its last words have to be the AI's too, or they are the first of theirs.
  const isOwn = (to: number) =>
    isIn(heard.slice(0, to), own) && isIn(heard.slice(to - 2, to), own);
  while (echoed > 2 && !isOwn(echoed)) echoed--;
  if (echoed <= 2) return text;
  // As it was written, from the first word that is theirs.
  let at = 0;
  const small = text.toLowerCase();
  for (const word of heard.slice(0, echoed)) {
    at = small.indexOf(word, at) + word.length;
  }
  return text.slice(at).replace(/^[\s.,!?…;:]+/, "");
}

/**
 * Whether these words, spoken over it, are meant to stop it. They may be the
 * beginning of more: asked again with every word that comes.
 */
export function isStopping(
  heard: string,
  saying: string,
  how: TCallInterrupt
): boolean {
  if (how === "never" || isEcho(heard, saying)) return false;
  const text = withoutEcho(heard, saying);
  if (isNod(text)) return false;
  const said = words(text).filter((word) => !FILLERS.has(word));
  if (how === "easily" || said.some((word) => STOPS.has(word))) return true;
  return said.filter((word) => !NODS.has(word)).length >= 2;
}
