/** What a browser says it is, in words: "Chrome on Windows". */

const first = (from: readonly (readonly [RegExp, string])[], text: string) =>
  from.find(([pattern]) => pattern.test(text))?.[1];

// Most of them also claim to be the ones below them.
const BROWSERS = [
  [/\bEdg(A|iOS)?\//, "Edge"],
  [/\b(OPR|OPiOS)\//, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\b(Firefox|FxiOS)\//, "Firefox"],
  [/\b(Chrome|CriOS|Chromium)\//, "Chrome"],
  [/\bVersion\/[\d.]+ .*Safari\//, "Safari"],
] as const;
const SYSTEMS = [
  [/\biPhone\b/, "iPhone"],
  [/\biPad\b/, "iPad"],
  [/\bAndroid\b/, "Android"],
  [/\bWindows\b/, "Windows"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bMac OS X\b|\bMacintosh\b/, "Mac"],
  [/\bLinux\b/, "Linux"],
] as const;

export function deviceOf(userAgent: string | null | undefined): {
  name: string | null;
  isPhone: boolean;
} {
  if (!userAgent) return { name: null, isPhone: false };
  const browser = first(BROWSERS, userAgent);
  const system = first(SYSTEMS, userAgent);
  return {
    name:
      browser && system
        ? `${browser} on ${system}`
        : (browser ?? system ?? null),
    isPhone: /\biPhone\b|\bAndroid\b.*\bMobile\b/.test(userAgent),
  };
}
