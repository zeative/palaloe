import type { TCallLine } from "@palaloe/contracts";
import type { TAiConnection, TTool } from "$pkg/ai";

export type TVoice = {
  /** One frame of the call. */
  hear: (frame: Int16Array) => void;
  close: () => void;
};

export type TBrief = {
  instructions: string;
  /** What to open with; the customer picked up, or was picked up. */
  opening: string;
  /** What it speaks unless they speak another: "id". */
  language: string;
  tools: TTool[];
};

export type THandlers = {
  /** Sound to play, faster than it is spoken, at the rate of a call. */
  speak: (pcm: Int16Array) => void;
  /**
   * They spoke over it: what is still waiting to be played is not said. Answers
   * with how much that was, in ms.
   */
  interrupted: () => number;
  said: (line: TCallLine) => void;
  /** A tool's answer, as JSON. */
  run: (name: string, args: string) => Promise<string>;
  /** It is gone: nobody is talking to them any more. */
  lost: (reason: string) => void;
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
  /** They began to speak. */
  | { began: true }
  /** They are done, and this is what they said. */
  | { said: string; language?: string }
  | { failed: string }
  | null;

/** One of the four who hear and speak, over what each has for it. */
export type TService = {
  /** Those for `language` first. Fails when the key is refused. */
  voices: (to: TAiConnection, language: string) => Promise<TListed[]>;
  /** A socket that writes out what it hears, one turn of theirs at a time. */
  ear: (
    to: TAiConnection,
    language: string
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
    line: {
      voice: string;
      text: string;
      /** Of the text, as far as is known. */
      language: string;
      /** What was said right before, for the tone. */
      before: string;
    },
    signal: AbortSignal
  ) => AsyncIterable<Uint8Array>;
  /** A recording as text; left out by those that cannot tell the language. */
  write?: (to: TAiConnection, recording: TRecording) => Promise<string>;
};

export type TRecording = {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
};
