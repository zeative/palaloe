import type { TCallSettings } from "@palaloe/contracts";
import type { TAiConnection } from "$pkg/ai";
import { bytesOf, samplesOf } from "../pcm";
import type { TBrief } from "../types";

export type TAs = {
  voice: string | null;
  how: Pick<TCallSettings, "speed" | "pause" | "interrupt">;
};

export const OUT_RATE = 24_000;

export const headersOf = (to: TAiConnection): Record<string, string> =>
  to.provider === "openai"
    ? { Authorization: `Bearer ${to.apiKey}` }
    : { "x-goog-api-key": to.apiKey ?? "" };

/** What they are to do first; nothing when the customer begins. */
export const openingOf = ({ opening, greeting }: TBrief) =>
  opening !== null && greeting ? `Say exactly this: "${greeting}"` : opening;

export const base64 = (pcm: Int16Array) =>
  Buffer.from(bytesOf(pcm)).toString("base64");
export const fromBase64 = (text: string) =>
  samplesOf(Buffer.from(text, "base64"));

/** Nobody says anything: asked whether they are there, and then said goodbye to. */
const GONE_MS = [8_000, 10_000];

/** Tells when it has been quiet for long. `isQuiet`: nobody speaks just now. */
export function whenGone(
  isQuiet: () => boolean,
  tell: (what: string) => void,
  /** It said goodbye, and may have forgotten to hang up. */
  hangUp: () => void
) {
  let since = performance.now();
  let asked = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    if (!isQuiet()) since = now;
    if (asked >= GONE_MS.length) {
      if (now - since < 3_000) return;
      asked = 0;
      hangUp();
    }
    const most = GONE_MS[asked];
    if (!most || now - since < most) return;
    since = now;
    asked++;
    tell(
      asked < GONE_MS.length
        ? "(They have said nothing for a while. Ask in a few words whether they are still there.)"
        : "(Still nothing. Say goodbye in a few words, and call hang_up.)"
    );
  }, 200);
  timer.unref();
  return {
    /** They are there. */
    heard() {
      since = performance.now();
      asked = 0;
    },
    stop: () => clearInterval(timer),
  };
}
