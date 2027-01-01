import { addCollection, addIcon, type IconifyJSON } from "@iconify/react";
import bundled from "./icons.json";

// Everything the app draws, so no icon waits on another server.
for (const set of bundled as unknown as IconifyJSON[]) addCollection(set);

// Iconify's `brand:instagram` renders as a flat black glyph here, which clashes with the
// coloured WhatsApp logo next to it; this is the glyph in Instagram's official gradient.
addIcon("brand:instagram", {
  width: 24,
  height: 24,
  body: `<defs><radialGradient id="brandIgGradient" cx="6.5" cy="23.5" r="24" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFD776"/><stop offset=".25" stop-color="#F3A554"/><stop offset=".55" stop-color="#F15C4F"/><stop offset=".75" stop-color="#D6249F"/><stop offset="1" stop-color="#6A3AE6"/></radialGradient></defs><path fill="url(#brandIgGradient)" d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4zm9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8A1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5a5 5 0 0 1-5 5a5 5 0 0 1-5-5a5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3a3 3 0 0 0 3 3a3 3 0 0 0 3-3a3 3 0 0 0-3-3"/>`,
});

/** WhatsApp with Meta's blue mark, for a number that goes through Meta. */
addIcon("brand:whatsapp-meta", {
  width: 24,
  height: 24,
  body: `<path fill="#22b556" d="M10.6 1.6a9 9 0 0 0-7.7 13.6l-1.2 4.5 4.6-1.2A9 9 0 1 0 10.6 1.6"/><path fill="#fff" d="M7.6 6.2c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.1s.9 2.4 1 2.6c.2.2 1.8 2.8 4.4 3.8 2.1.8 2.6.7 3 .6.5 0 1.5-.6 1.7-1.2s.2-1.1.2-1.2c-.1-.1-.3-.2-.5-.3l-1.7-.8c-.3-.1-.4-.2-.6.1l-.8 1c-.2.2-.3.2-.6.1a7 7 0 0 1-3.4-3c-.2-.3 0-.4.1-.5l.4-.5.2-.4v-.4z"/><circle cx="18.3" cy="18.3" r="5.2" fill="#0866ff" stroke="var(--background)" stroke-width="1.4"/><path fill="none" stroke="#fff" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" d="M15.6 18.9c0-1.3.7-2.2 1.4-2.2 1.3 0 1.6 3.3 2.7 3.3.6 0 1.1-.5 1.1-1.4 0-1.1-.6-1.9-1.2-1.9-1.2 0-1.6 3.3-2.9 3.3-.6 0-1.1-.4-1.1-1.1"/>`,
});

export const INSTAGRAM_LOGO = "brand:instagram";

// Marketplace glyphs: a shopping bag in each marketplace's colour, drawn here so
// the inbox does not depend on a remote icon set for them.
const bag = (fill: string) =>
  `<path fill="${fill}" d="M4.6 7.2h14.8l-1.05 13.1A1.9 1.9 0 0 1 16.46 22H7.54a1.9 1.9 0 0 1-1.89-1.7z"/><path fill="none" stroke="${fill}" stroke-width="1.8" stroke-linecap="round" d="M8.6 9.4V6.4a3.4 3.4 0 0 1 6.8 0v3"/><path fill="#fff" d="M12 11.6c-1.5 0-2.5.8-2.5 1.9c0 2.3 3.9 1.6 3.9 3.1c0 .5-.6.9-1.4.9c-.9 0-1.6-.4-2.1-1l-.7.8c.6.7 1.6 1.2 2.8 1.2c1.6 0 2.7-.8 2.7-2c0-2.4-3.9-1.7-3.9-3.1c0-.5.5-.8 1.2-.8c.7 0 1.3.3 1.7.7l.7-.8c-.6-.6-1.4-.9-2.4-.9"/>`;

addIcon("brand:shopee", { width: 24, height: 24, body: bag("#EE4D2D") });

// TikTok's note on its black bag; white with a black note on a dark ground, as
// TikTok turns it round itself.
const TIKTOK_NOTE = `<path fill="#ff004f" d="M189.72 104.421c18.678 13.345 41.56 21.197 66.273 21.197v-47.53a67 67 0 0 1-13.918-1.456v37.413c-24.711 0-47.59-7.851-66.272-21.195v96.996c0 48.523-39.356 87.855-87.9 87.855c-18.113 0-34.949-5.473-48.934-14.86c15.962 16.313 38.222 26.432 62.848 26.432c48.548 0 87.905-39.332 87.905-87.857v-96.995zm17.17-47.952c-9.546-10.423-15.814-23.893-17.17-38.785v-6.113h-13.189c3.32 18.927 14.644 35.097 30.358 44.898M69.673 225.607a40 40 0 0 1-8.203-24.33c0-22.192 18.001-40.186 40.21-40.186a40.3 40.3 0 0 1 12.197 1.883v-48.593c-4.61-.631-9.262-.9-13.912-.801v37.822a40.3 40.3 0 0 0-12.203-1.882c-22.208 0-40.208 17.992-40.208 40.187c0 15.694 8.997 29.281 22.119 35.9"/><path fill="var(--channel-tiktok-note)" d="M175.803 92.849c18.683 13.344 41.56 21.195 66.272 21.195V76.631c-13.794-2.937-26.005-10.141-35.186-20.162c-15.715-9.802-27.038-25.972-30.358-44.898h-34.643v189.843c-.079 22.132-18.049 40.052-40.21 40.052c-13.058 0-24.66-6.221-32.007-15.86c-13.12-6.618-22.118-20.206-22.118-35.898c0-22.193 18-40.187 40.208-40.187c4.255 0 8.356.662 12.203 1.882v-37.822c-47.692.985-86.047 39.933-86.047 87.834c0 23.912 9.551 45.589 25.053 61.428c13.985 9.385 30.82 14.86 48.934 14.86c48.545 0 87.9-39.335 87.9-87.857z"/><path fill="#00f2ea" d="M242.075 76.63V66.516a66.3 66.3 0 0 1-35.186-10.047a66.47 66.47 0 0 0 35.186 20.163M176.53 11.57a68 68 0 0 1-.728-5.457V0h-47.834v189.845c-.076 22.13-18.046 40.05-40.208 40.05a40.06 40.06 0 0 1-18.09-4.287c7.347 9.637 18.949 15.857 32.007 15.857c22.16 0 40.132-17.918 40.21-40.05V11.571zM99.966 113.58v-10.769a89 89 0 0 0-12.061-.818C39.355 101.993 0 141.327 0 189.845c0 30.419 15.467 57.227 38.971 72.996c-15.502-15.838-25.053-37.516-25.053-61.427c0-47.9 38.354-86.848 86.048-87.833"/>`;
// The same note by itself, black on white and the other way round.
addIcon("brand:tiktok", {
  width: 24,
  height: 24,
  body: `<g transform="translate(1.9 .6) scale(.0787)">${TIKTOK_NOTE.replace("--channel-tiktok-note", "--channel-tiktok")}</g>`,
});
addIcon("brand:tiktok-shop", {
  width: 24,
  height: 24,
  body: `<path fill="var(--channel-tiktok)" d="M4.2 7h15.6l1 12.7A2.15 2.15 0 0 1 18.65 22H5.35a2.15 2.15 0 0 1-2.15-2.3z"/><path fill="none" stroke="var(--channel-tiktok)" stroke-width="1.7" stroke-linecap="round" d="M8.3 9V6.1a3.7 3.7 0 0 1 7.4 0V9"/><g transform="translate(6.85 8.7) scale(.0405)">${TIKTOK_NOTE}</g>`,
});

// Threads has no colour of its own either (the drawing is Simple Icons', CC0).
addIcon("brand:threads", {
  width: 24,
  height: 24,
  body: `<path fill="var(--channel-tiktok)" d="M18.263 11.097c-.03-3.486-1.92-5.586-5.111-5.586c-2.13 0-3.922.963-4.863 2.499l2.062 1.438c.535-.843 1.272-1.543 2.628-1.543c1.528 0 2.318.85 2.544 2.431a15 15 0 0 0-2.236-.173c-4.125 0-6.068 1.867-6.068 4.336s1.943 3.99 4.804 3.99c3.139 0 5.013-2.115 5.781-4.735c.798.361 1.348 1.204 1.348 2.47c0 3.387-3.907 5.232-7.22 5.232c-4.885 0-8.077-3.207-8.077-8.424c0-6.392 4.223-10.487 9.9-10.487c3.808 0 5.69 1.671 6.97 3.914l2.108-1.475C21.44 2.078 18.331 0 13.663 0C6.227 0 1.168 5.277 1.168 12.934c0 7 4.953 11.066 10.856 11.066c4.878 0 9.809-2.846 9.809-7.716c0-2.545-1.46-4.231-3.569-5.187m-6.33 4.855c-1.077 0-2.026-.512-2.026-1.453c0-1.483 1.822-1.934 3.606-1.934c.678 0 1.34.045 1.927.173c-.422 1.927-1.671 3.215-3.508 3.214Z"/>`,
});

// Channels to come, in one colour like the others of their row. Simple Icons has
// neither of these two.
addIcon("brand:tokopedia", {
  width: 24,
  height: 24,
  body: `<path fill="currentColor" fill-rule="evenodd" d="M8 7V6a4 4 0 0 1 8 0v1h3.2A1.8 1.8 0 0 1 21 8.8V18a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V8.8A1.8 1.8 0 0 1 4.8 7zm1.7 0h4.6V6a2.3 2.3 0 0 0-4.6 0zM8.4 10.2a3.6 3.6 0 1 0 2.5 6.2L12 18l1.1-1.6a3.6 3.6 0 1 0 0-5.2a3 3 0 0 0-2.2 0a3.6 3.6 0 0 0-2.5-1m0 1.6a2 2 0 1 1 0 4a2 2 0 0 1 0-4m7.2 0a2 2 0 1 1 0 4a2 2 0 0 1 0-4"/><circle cx="8.9" cy="13.4" r="1" fill="currentColor"/><circle cx="15.1" cy="13.4" r="1" fill="currentColor"/>`,
});
addIcon("brand:lazada", {
  width: 24,
  height: 24,
  body: `<path fill="currentColor" fill-rule="evenodd" d="M11.2 6.7L7.1 4.3a1.6 1.6 0 0 0-1.6 0L2.8 5.9A1.6 1.6 0 0 0 2 7.3v7.3c0 .6.3 1.1.8 1.4l8.4 4.9c.5.3 1.1.3 1.6 0l8.4-4.9c.5-.3.8-.8.8-1.4V7.3c0-.6-.3-1.1-.8-1.4l-2.7-1.6a1.6 1.6 0 0 0-1.6 0l-4.1 2.4c-.5.3-1.1.3-1.6 0m-6.9.9l6.8 4v6.9l-7.2-4.2V8zm15.4 0l.4.4v6.3l-7.2 4.2v-6.9z"/>`,
});

export const SHOPEE_LOGO = "brand:shopee";
export const TIKTOK_SHOP_LOGO = "brand:tiktok-shop";
