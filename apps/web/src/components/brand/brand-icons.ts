import { addIcon } from "@iconify/react";

// Iconify's `brand:instagram` renders as a flat black glyph here, which clashes with the
// coloured WhatsApp logo next to it; this is the glyph in Instagram's official gradient.
addIcon("brand:instagram", {
  width: 24,
  height: 24,
  body: `<defs><radialGradient id="brandIgGradient" cx="6.5" cy="23.5" r="24" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFD776"/><stop offset=".25" stop-color="#F3A554"/><stop offset=".55" stop-color="#F15C4F"/><stop offset=".75" stop-color="#D6249F"/><stop offset="1" stop-color="#6A3AE6"/></radialGradient></defs><path fill="url(#brandIgGradient)" d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4zm9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8A1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5a5 5 0 0 1-5 5a5 5 0 0 1-5-5a5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3a3 3 0 0 0 3 3a3 3 0 0 0 3-3a3 3 0 0 0-3-3"/>`,
});

export const INSTAGRAM_LOGO = "brand:instagram";

// Marketplace glyphs: a plain shopping bag in each marketplace's colour, drawn here so
// the inbox does not depend on a remote icon set for them.
const bag = (fill: string) =>
  `<path fill="${fill}" d="M4.6 7.2h14.8l-1.05 13.1A1.9 1.9 0 0 1 16.46 22H7.54a1.9 1.9 0 0 1-1.89-1.7z"/><path fill="none" stroke="${fill}" stroke-width="1.8" stroke-linecap="round" d="M8.6 9.4V6.4a3.4 3.4 0 0 1 6.8 0v3"/><path fill="#fff" d="M12 11.6c-1.5 0-2.5.8-2.5 1.9c0 2.3 3.9 1.6 3.9 3.1c0 .5-.6.9-1.4.9c-.9 0-1.6-.4-2.1-1l-.7.8c.6.7 1.6 1.2 2.8 1.2c1.6 0 2.7-.8 2.7-2c0-2.4-3.9-1.7-3.9-3.1c0-.5.5-.8 1.2-.8c.7 0 1.3.3 1.7.7l.7-.8c-.6-.6-1.4-.9-2.4-.9"/>`;

addIcon("brand:shopee", { width: 24, height: 24, body: bag("#EE4D2D") });
addIcon("brand:tokopedia-shop", {
  width: 24,
  height: 24,
  body: `<path fill="#00AA5B" d="M4.6 7.2h14.8l-1.05 13.1A1.9 1.9 0 0 1 16.46 22H7.54a1.9 1.9 0 0 1-1.89-1.7z"/><path fill="none" stroke="#00AA5B" stroke-width="1.8" stroke-linecap="round" d="M8.6 9.4V6.4a3.4 3.4 0 0 1 6.8 0v3"/><circle cx="9.6" cy="14.4" r="1.5" fill="#fff"/><circle cx="14.4" cy="14.4" r="1.5" fill="#fff"/>`,
});

export const SHOPEE_LOGO = "brand:shopee";
export const TOKOPEDIA_SHOP_LOGO = "brand:tokopedia-shop";
