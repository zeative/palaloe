import {
  CALL_LANGUAGE_AUTO,
  type CALL_LANGUAGES,
  type TCallSettings,
} from "@palaloe/contracts";
import type { TPhrases } from "$pkg/voice/types";

/**
 * What is spoken on a call. An ear that is told nothing takes Indonesian on a
 * phone line for Japanese, so it is told what is likely, by where the number is
 * from.
 */

type TLanguage = (typeof CALL_LANGUAGES)[number];

/** By how a number begins, the longest first. English is what is left. */
const SPOKEN: [prefixes: string, language: TLanguage][] = [
  ["886 852 853 86", "zh"],
  ["351 55 244 258", "pt"],
  [
    "34 52 54 56 57 51 58 53 591 593 595 598 502 503 504 505 506 507 1809 1829 1849",
    "es",
  ],
  ["380", "uk"],
  ["966 971 974 973 965 968 962 961 964 963 967 970 20 212 213 216 218", "ar"],
  ["62", "id"],
  ["60 673", "ms"],
  ["63", "fil"],
  ["66", "th"],
  ["84", "vi"],
  ["81", "ja"],
  ["82", "ko"],
  ["91", "hi"],
  ["49 43", "de"],
  ["33 221 225 237", "fr"],
  ["39", "it"],
  ["31", "nl"],
  ["48", "pl"],
  ["7", "ru"],
  ["90", "tr"],
];

/** The language of a number in international digits; null when it says little. */
export function languageOf(phone: string | null | undefined): TLanguage | null {
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (!digits) return null;
  let best: { length: number; language: TLanguage } | null = null;
  for (const [prefixes, language] of SPOKEN) {
    for (const prefix of prefixes.split(" ")) {
      if (digits.startsWith(prefix) && prefix.length > (best?.length ?? 0)) {
        best = { length: prefix.length, language };
      }
    }
  }
  return best?.language ?? null;
}

/**
 * What it speaks, and what it may hear, the likeliest first. Told one language
 * by the owner, there is no other.
 */
export function languagesOf(
  { language: chosen }: Pick<TCallSettings, "language">,
  {
    agent,
    phone,
  }: {
    /** Null without one of its own. */ agent: string | null;
    phone: string | null;
  }
): { language: string; hears: string[] } {
  if (chosen !== CALL_LANGUAGE_AUTO) {
    return { language: chosen, hears: [chosen] };
  }
  const theirs = languageOf(phone);
  const language = agent ?? theirs ?? "en";
  return {
    language,
    hears: [...new Set([theirs ?? language, language, "en"])],
  };
}

/** What someone hears when they call, and what a caller may ask. */
const WORDS: Record<string, [hello: string, question: string]> = {
  id: [
    "Halo kak, terima kasih sudah menelepon. Ada yang bisa aku bantu?",
    "Halo kak, hari ini buka sampai jam berapa ya?",
  ],
  en: [
    "Hi, thanks for calling. How can I help you today?",
    "Hi, until what time are you open today?",
  ],
  ms: [
    "Helo, terima kasih kerana menelefon. Apa yang boleh saya bantu?",
    "Helo, hari ini buka sampai pukul berapa?",
  ],
  es: [
    "Hola, gracias por llamar. ¿En qué puedo ayudarte?",
    "Hola, ¿hasta qué hora abren hoy?",
  ],
  pt: [
    "Olá, obrigado por ligar. Como posso ajudar?",
    "Olá, até que horas vocês ficam abertos hoje?",
  ],
  fr: [
    "Bonjour, merci de votre appel. Comment puis-je vous aider ?",
    "Bonjour, vous êtes ouverts jusqu'à quelle heure aujourd'hui ?",
  ],
  de: [
    "Hallo, danke für Ihren Anruf. Wie kann ich helfen?",
    "Hallo, bis wann haben Sie heute geöffnet?",
  ],
  it: [
    "Ciao, grazie per la chiamata. Come posso aiutarti?",
    "Ciao, fino a che ora siete aperti oggi?",
  ],
  nl: [
    "Hallo, bedankt voor het bellen. Waarmee kan ik helpen?",
    "Hallo, tot hoe laat zijn jullie vandaag open?",
  ],
};

export function wordsIn(own: string) {
  const language = WORDS[own] ? own : "en";
  const [hello, question] = WORDS[language] as [string, string];
  return { language, hello, question };
}

/**
 * What it says when there is no time to think of something. "Hmm" is one in every
 * language, and what it says for the ones that are not here.
 */
const PHRASES: Record<string, TPhrases> = {
  id: {
    wait: ["Hmm...", "Sebentar ya...", "Masih dicek ya, dikit lagi..."],
    again: "Maaf, gimana tadi?",
    bye: "Oke, makasih ya. Dadah!",
    sorry:
      "Aduh, maaf ya, sambungannya lagi ada gangguan. Nanti tim kami lanjut di chat, ya.",
  },
  en: {
    wait: ["Hmm...", "One second...", "Still looking, almost there..."],
    again: "Sorry, what was that?",
    bye: "Alright, thank you. Bye!",
    sorry:
      "I'm so sorry, something is wrong with the line. My colleagues will get back to you in the chat.",
  },
  ms: {
    wait: ["Hmm...", "Sekejap ya...", "Masih semak ni, sikit lagi..."],
    again: "Maaf, apa tadi?",
    bye: "Baik, terima kasih ya. Bye!",
    sorry:
      "Maaf ya, talian ada gangguan. Nanti pasukan kami sambung dalam chat.",
  },
  es: {
    wait: ["Hmm...", "Un momento...", "Sigo mirando, ya casi..."],
    again: "Perdona, ¿cómo dices?",
    bye: "Vale, muchas gracias. ¡Hasta luego!",
    sorry:
      "Lo siento mucho, hay un problema con la línea. Mis compañeros te escriben por el chat.",
  },
  pt: {
    wait: ["Hmm...", "Só um momento...", "Ainda estou vendo, quase lá..."],
    again: "Desculpe, como disse?",
    bye: "Certo, muito obrigado. Até logo!",
    sorry:
      "Desculpe, há um problema na linha. A nossa equipa continua no chat.",
  },
  fr: {
    wait: ["Hmm...", "Un instant...", "Je regarde encore, j'y suis presque..."],
    again: "Pardon, vous disiez ?",
    bye: "Très bien, merci beaucoup. Au revoir !",
    sorry:
      "Je suis désolé, il y a un problème sur la ligne. Mes collègues vous répondent dans le chat.",
  },
  de: {
    wait: ["Hmm...", "Einen Moment...", "Ich schaue noch, gleich hab ich's..."],
    again: "Entschuldigung, wie bitte?",
    bye: "Alles klar, vielen Dank. Tschüss!",
    sorry:
      "Es tut mir leid, die Leitung ist gestört. Meine Kollegen melden sich im Chat.",
  },
  it: {
    wait: ["Hmm...", "Un attimo...", "Sto ancora guardando, ci siamo quasi..."],
    again: "Scusa, come dicevi?",
    bye: "Va bene, grazie mille. Ciao!",
    sorry:
      "Mi dispiace, c'è un problema sulla linea. I miei colleghi ti rispondono in chat.",
  },
  nl: {
    wait: ["Hmm...", "Momentje...", "Ik kijk nog even, bijna..."],
    again: "Sorry, wat zei je?",
    bye: "Oké, bedankt. Dag!",
    sorry:
      "Het spijt me, er is iets mis met de lijn. Mijn collega's reageren in de chat.",
  },
};

export const phrasesIn = (language: string): TPhrases =>
  PHRASES[language] ?? { ...(PHRASES.en as TPhrases), wait: ["Hmm..."] };
