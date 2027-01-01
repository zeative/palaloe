const PREFIX = "threads:";

/** How a post, or a profile, is kept: its number alone could be one of Instagram's. */
export const keyOf = (id: string) => `${PREFIX}${id}`;
export const postOf = (key: string) =>
  key.startsWith(PREFIX) ? key.slice(PREFIX.length) : key;
