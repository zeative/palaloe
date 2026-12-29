import type {
  TCallLine,
  TCallPause,
  TCallSettings,
  TCallTone,
  TVoiceModel,
} from "@palaloe/contracts";
import type { TAiConnection, TTool } from "$pkg/ai";

export type TVoice = {
  /** One frame of the call. */
  hear: (frame: Int16Array) => void;
  close: () => void;
};

export type TBrief = {
  instructions: string;
  /** What to open with; null leaves the first word to them. */
  opening: string | null;
  /** Its first words as they are, instead of some it thinks of. */
  greeting?: string;
  /** What it speaks unless they speak another: "id". */
  language: string;
  /** What they may speak, the likeliest first; one is the only one. */
  hears: string[];
  tools: TTool[];
  /** What it says when there is no time to think of something. */
  phrases?: TPhrases;
};

/** Ready to be said, in the language of the call. */
export type TPhrases = {
  /** While they wait: the first after a moment, the next when it still takes time. */
  wait: string[];
  /** It has no answer, and asks for the question once more. */
  again: string;
  /** It hangs up. */
  bye: string;
  /** Something broke: they are not left with a dead line. */
  sorry: string;
};

/** The parts of an answer, in ms: until its first sentence, and its first sound. */
export type TTiming = { think: number; speak: number };

export type THandlers = {
  /** Sound to play, faster than it is spoken, at the rate of a call. */
  speak: (pcm: Int16Array) => void;
  /**
   * They spoke over it: what is still waiting to be played is not said. Answers
   * with how much that was, in ms.
   */
  interrupted: () => number;
  /** How much of it is still to be played, in ms. */
  left: () => number;
  /** Silent for a moment, and on from there when it was nothing. */
  hold: (isHeld: boolean) => void;
  said: (line: TCallLine) => void;
  /** A tool's answer, as JSON. */
  run: (name: string, args: string) => Promise<string>;
  /** It is gone: nobody is talking to them any more. */
  lost: (reason: string) => void;
  /** It was to hang up, and they said something after all. */
  stay?: () => void;
  /** An answer began; left out by those that do it all in one. */
  timed?: (parts: TTiming) => void;
};

/** Ends the call. Nothing is said after it. */
export const HANG_UP = "hang_up";

/** A voice of a provider's, before it is put in words for people. */
export type TListed = {
  id: string;
  name: string;
  /** What kind it is: "Female", "British". */
  traits: string[];
  /** The one it grew up with: "id", "en-GB". */
  language: string | null;
};

/** What the ear makes of an event. */
export type THeard =
  /** They speak, and these are the words so far. */
  | { hears: string }
  /**
   * They seem done, and this is what they said so far. When they go on after all,
   * it is not told: some ears only write the same words down once more.
   */
  | { maybe: string }
  /** They are done, and this is what they said. */
  | { said: string; language?: string }
  | { failed: string }
  | null;

export type TListening = {
  model: string;
  /** What to expect, the likeliest first. */
  languages: string[];
  pause: TCallPause;
  /** Whether it is of use to know that they seem done. */
  isEarly: boolean;
};

export type TLine = {
  voice: string;
  text: string;
  /** Of the text, as far as is known. */
  language: string;
  /** It is that one for sure. */
  isSure: boolean;
  /** What was said right before, for the tone. */
  before: string;
  /** Null where the voice is the model. */
  model: string | null;
  speed: number;
  /** Null for how the voice was made. */
  tone: TCallTone | null;
};

/** So many letters of a line are said by this time into its sound, in ms. */
export type TReached = (letters: number, ms: number) => void;

/** A voice that stays on the line, so one melody goes over all that it says. */
export type TTalker = {
  /** `isNew`: it is their turn no more, and an answer begins. */
  say: (
    line: { text: string; isNew: boolean },
    signal: AbortSignal,
    reached: TReached
  ) => AsyncIterable<Uint8Array>;
  close: () => void;
};

/** One of the four who hear and speak, over what each has for it. */
export type TService = {
  /** Those for `language` first. Fails when the key is refused. */
  voices: (to: TAiConnection, language: string) => Promise<TListed[]>;
  /** What it speaks with, the usual one first; none where the voice is the model. */
  speech: (to: TAiConnection) => Promise<TVoiceModel[]>;
  /** What it hears with on a call, the usual one first. */
  ears: readonly [TVoiceModel, ...TVoiceModel[]];
  /** A socket that writes out what it hears, one turn of theirs at a time. */
  ear: (
    to: TAiConnection,
    how: TListening
  ) => {
    url: string;
    headers: Record<string, string>;
    greeting?: Record<string, unknown>;
    isReady?: (event: Record<string, unknown>) => boolean;
    /** A frame of the call as it wants to have it. */
    frame: (pcm: Int16Array) => Record<string, unknown> | Uint8Array;
    read: (event: Record<string, unknown>) => THeard;
  };
  /** One sentence as sound: 16 bits, at the rate of a call, as it is made. */
  say: (
    to: TAiConnection,
    line: TLine,
    signal: AbortSignal
  ) => AsyncIterable<Uint8Array>;
  /** For the length of a call; null for a model that takes a line at a time. */
  talker?: (
    to: TAiConnection,
    how: Pick<TLine, "voice" | "model" | "language" | "tone">
  ) => TTalker | null;
  /** Whether it takes cues, "[chuckles]", and does not read them out loud. */
  hasCues?: (model: string | null) => boolean;
  /** A recording as text; left out by those that cannot tell the language. */
  write?: (to: TAiConnection, recording: TRecording) => Promise<string>;
};

export type TRecording = {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
};

/** Of the settings of a call, what is about how it sounds. */
export type TSound = Pick<TCallSettings, "speech" | "speed" | "tone">;
