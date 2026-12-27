import { ulid } from "ulid";

/** What the ids of the sample shop's rows start with. No real id does. */
export const SAMPLE_PREFIX = "sample_";

export const sampleId = () => `${SAMPLE_PREFIX}${ulid()}`;
export const isSample = (id: string) => id.startsWith(SAMPLE_PREFIX);
