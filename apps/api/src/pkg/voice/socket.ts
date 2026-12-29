import { AiError, asString, isObject, type TAiConnection } from "$pkg/ai";

export type TEvent = Record<string, unknown>;
export type TSend = (event: TEvent | Uint8Array) => void;

const OPEN_MS = 10_000;

/** A socket that speaks JSON, open once `isReady` has seen what it waits for. */
export function connect(
  to: TAiConnection,
  { url, headers }: { url: string; headers: Record<string, string> },
  {
    greet,
    isReady,
    handle,
    lost,
    openMs = OPEN_MS,
  }: {
    greet?: (send: TSend) => void;
    /** Left out where nothing is said before the first words. */
    isReady?: (event: TEvent) => boolean;
    handle: (event: TEvent, send: TSend) => void;
    lost: (reason: string) => void;
    /** Where somebody waits, the next try is worth more than a late answer. */
    openMs?: number;
  }
): Promise<{ send: TSend; close: () => void }> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url.replace(/^http/, "ws"), {
      headers,
    } as unknown as string[]);
    let isOpen = false;
    let isDone = false;
    const send: TSend = (event) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      socket.send(
        event instanceof Uint8Array
          ? (event as Uint8Array<ArrayBuffer>)
          : JSON.stringify(event)
      );
    };
    const close = () => {
      isDone = true;
      clearTimeout(late);
      socket.close(1000);
    };
    const fail = (reason: string) => {
      if (isDone) return;
      close();
      if (isOpen) lost(reason);
      else reject(new AiError(reason, 502, to.provider));
    };
    const open = () => {
      isOpen = true;
      clearTimeout(late);
      resolve({ send, close });
    };
    const late = setTimeout(() => fail("It did not answer in time"), openMs);
    socket.onopen = () => {
      greet?.(send);
      if (!isReady) open();
    };
    socket.onerror = () => fail("It could not be reached");
    socket.onclose = ({ code, reason }) =>
      fail(reason || `It hung up (${code})`);
    // Read at once and in order: sound that overtakes itself is noise.
    socket.binaryType = "arraybuffer";
    socket.onmessage = ({ data }) => {
      const text =
        typeof data === "string" ? data : new TextDecoder().decode(data);
      let event: unknown;
      try {
        event = JSON.parse(text);
      } catch {
        return;
      }
      if (!isObject(event) || isDone) return;
      if (!isOpen && isObject(event.error)) {
        return fail(asString(event.error.message) ?? "It refused");
      }
      if (!isOpen && isReady?.(event)) open();
      handle(event, send);
    };
  });
}
