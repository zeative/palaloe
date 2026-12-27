/** Our end of a call, whatever carries it. */
export type TLine = {
  /** One frame of sound (see the contracts). */
  say: (frame: Int16Array) => void;
  hangUp: () => Promise<void>;
};

export type TLineHandlers = {
  heard: (frame: Int16Array) => void;
  /** Someone picked up, and sound can go both ways. */
  answered: () => void;
  /** Once, whoever ended it. */
  ended: () => void;
};
