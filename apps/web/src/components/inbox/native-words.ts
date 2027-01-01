import {
  type TCallRecord,
  type TShownNative,
  callLength,
} from "@palaloe/contracts";
import { t, tn } from "@/i18n";

/**
 * What is not a text in a few words, for the list and quotes. The contract has the same in
 * English (`nativeText`), for the AI and for other programs.
 */

function callWords({ direction, outcome, seconds }: TCallRecord): string {
  if (outcome === "missed" && direction === "in") return t("Missed call");
  if (outcome === "missed") return t("No answer");
  if (outcome === "declined") return t("Declined call");
  if (outcome === "failed") return t("Call failed");
  if (outcome === "elsewhere") return t("Call answered on the phone");
  return seconds > 0
    ? t("Call, {time}", { time: callLength(seconds) })
    : t("Call");
}

export function nativeWords(native: TShownNative): string {
  switch (native.type) {
    case "contact":
      return `${t("Contact")}: ${native.people.map(({ name }) => name).join(", ")}`;
    case "location":
      return `${native.isLive ? t("Live location") : t("Location")}: ${
        [native.name, native.address].filter(Boolean).join(", ") ||
        `${native.latitude}, ${native.longitude}`
      }`;
    case "poll":
      return `${t("Poll")}: ${native.question}`;
    case "buttons":
      return native.options.map((option) => `[${option}]`).join(" ");
    case "product":
      return `${t("Product")}: ${native.title}`;
    case "order":
      return `${t("Order")}: ${tn(native.count, "{n} item", "{n} items")}`;
    case "cards": {
      const [card] = native.cards;
      return (
        card?.title ??
        card?.text?.split("\n")[0] ??
        card?.fields[0]?.name ??
        native.buttons.map(({ label }) => `[${label}]`).join(" ")
      );
    }
    case "call":
      return callWords(native);
    case "may-call":
      return native.answer === null
        ? t("Asked if we may call")
        : native.answer === "yes"
          ? t("You may call them")
          : t("They'd rather not be called");
  }
}
