"use client";

import { Icon } from "./icon";

/** Announced, and not there yet: as in the app (constants/platforms.ts). */
const COMING = [
  ["brand:tokopedia", "Tokopedia"],
  ["brand:lazada", "Lazada"],
  ["simple-icons:blibli", "Blibli"],
  ["simple-icons:telegram", "Telegram"],
  ["simple-icons:messenger", "Messenger"],
  ["simple-icons:line", "LINE"],
  ["simple-icons:wechat", "WeChat"],
  ["simple-icons:zalo", "Zalo"],
  ["simple-icons:kakaotalk", "KakaoTalk"],
  ["simple-icons:viber", "Viber"],
  ["simple-icons:discord", "Discord"],
  ["simple-icons:x", "X"],
  ["simple-icons:amazon", "Amazon"],
  ["simple-icons:ebay", "eBay"],
  ["simple-icons:shopify", "Shopify"],
  ["solar:chat-round-dots-bold", "Website chat"],
] as const;

/** The next channels, in the dark until a light passes over them. */
export function Coming() {
  return (
    <section
      aria-labelledby="coming-title"
      onPointerMove={({ currentTarget, clientX, clientY }) => {
        const { left, top } = currentTarget.getBoundingClientRect();
        currentTarget.style.setProperty("--x", `${clientX - left}px`);
        currentTarget.style.setProperty("--y", `${clientY - top}px`);
      }}
      className="spotlight group relative isolate mt-20 overflow-hidden rounded-[1.75rem] bg-[#0b0b0d] text-white md:mt-28"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 px-6 pt-10 pb-9 md:px-12 md:pt-14 md:pb-12">
        <h3 id="coming-title" className="type-section max-w-[12ch]">
          Everywhere else is next
        </h3>
        <p className="border-brand/70 text-brand inline-flex h-11 items-center rounded-full border px-5 font-semibold">
          Coming soon
        </p>
      </div>
      <ul className="grid grid-cols-4 gap-px bg-white/8 pt-px md:grid-cols-8">
        {COMING.map(([logo, name]) => (
          <li
            key={name}
            className="hover:text-brand flex flex-col items-center gap-3 bg-[#0b0b0d] px-1 py-6 text-white/55 transition-colors duration-300 md:gap-4 md:py-9"
          >
            <Icon name={logo} className="size-7 md:size-9" />
            <span className="text-center text-[0.6875rem] font-medium md:text-sm">
              {name}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
