export const REPOSITORY = "https://github.com/zeative/palaloe";
const file = (path: string) => `${REPOSITORY}/blob/main/${path}`;
export const DOCS = {
  hosting: file("docs/self-hosting.md"),
  channels: file("docs/channels.md"),
  store: file("docs/store-connection.md"),
  licence: file("LICENSE"),
  security: file("SECURITY.md"),
  contributing: file("CONTRIBUTING.md"),
};

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Whose site it is on, for what has to be a whole address. */
export const SITE_URL = (
  process.env.SITE_URL ?? "http://localhost:3012"
).replace(/\/+$/, "");
/** And this page on it. */
export const PAGE_URL = `${SITE_URL}${BASE_PATH}/`;

/** A file in public/, wherever the site is put. */
export const asset = (path: string) => `${BASE_PATH}${path}`;
