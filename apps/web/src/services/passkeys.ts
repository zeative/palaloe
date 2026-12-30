import {
  type TPasskey,
  type TPasskeyAnswer,
  type TPasskeyAsk,
  apiUrl,
} from "@palaloe/contracts";
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import { useSyncExternalStore } from "react";
import { t } from "@/i18n";
import { request } from "@/utils/api";

const { auth } = apiUrl;

/** A passkey belongs to a name over HTTPS: an address of digits has none. */
const isPossible = () =>
  browserSupportsWebAuthn() &&
  window.isSecureContext &&
  !/^[\d.]+$|:/.test(window.location.hostname);

const never = () => () => {};
/** Whether this browser can use one here. False until it is there to ask. */
export const useCanPasskey = () =>
  useSyncExternalStore(never, isPossible, () => false);

/** They closed the browser's own window: nothing to say about that. */
export class PasskeyClosed extends Error {}

/** Of their own accord or because it took too long, the browser does not tell. */
async function unlessClosed<T>(run: Promise<T>): Promise<T> {
  try {
    return await run;
  } catch (error) {
    const { name, code } = error as { name?: string; code?: string };
    if (code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED")
      throw new Error(t("This device has one already"));
    if (name === "NotAllowedError" || name === "AbortError")
      throw new PasskeyClosed();
    throw new Error(t("The passkey didn't work. Try again."));
  }
}

/** Has them show who they are, for signing in or to confirm it. */
export async function signWithPasskey(): Promise<TPasskeyAnswer> {
  const { ticket, options } = await request<TPasskeyAsk>(
    "post",
    auth.passkeyAsk,
  );
  const credential = await unlessClosed(
    startAuthentication({
      optionsJSON: options as unknown as Parameters<
        typeof startAuthentication
      >[0]["optionsJSON"],
    }),
  );
  return { ticket, credential: credential as never };
}

/** Makes a new one on this device, or wherever they keep them. */
export async function addPasskey(): Promise<TPasskey[]> {
  const { ticket, options } = await request<TPasskeyAsk>(
    "post",
    auth.passkeyNew,
  );
  const credential = await unlessClosed(
    startRegistration({
      optionsJSON: options as unknown as Parameters<
        typeof startRegistration
      >[0]["optionsJSON"],
    }),
  );
  return request<TPasskey[]>("post", auth.passkeys, { ticket, credential });
}
