import { monotonicFactory } from "ulid";

/**
 * An ID that is always later than the one before it, also within the same
 * millisecond, where a plain ulid is as likely to be earlier. For rows whose ID
 * says what came first. The next one can be guessed: not for what a link opens.
 */
const next = monotonicFactory();
export const nextId = () => next();
