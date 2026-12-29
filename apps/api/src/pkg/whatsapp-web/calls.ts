import type { TLine, TLineHandlers } from "$pkg/voice/line";
import { bytesOf, samplesOf } from "$pkg/voice/pcm";
import * as Engine from "./engine";
import { call, deviceOf, WhatsappWebError } from "./index";

/**
 * Calls on a number linked by its QR code. The engine is on the line; sound
 * goes to and from it over a socket, a frame of 60 ms at a time.
 */

/** Whether the engine that is here was built to call (apps/api/engine). */
export const canCall = Engine.canCall;

type TStatus = { call_id?: string; audio_token?: string; state?: string };

const ASK_MS = 250;

async function attach(
  deviceId: string,
  { call_id: id, audio_token: token, state }: TStatus,
  on: TLineHandlers
): Promise<TLine> {
  if (!id || !token) throw new WhatsappWebError("The call did not start", 502);
  const engine = await Engine.start();
  const query = new URLSearchParams({ device_id: deviceId, call_id: id });
  const socket = new WebSocket(
    `${engine.base.replace(/^http/, "ws")}/call/audio?${query}`,
    { headers: { Authorization: engine.authorization } } as unknown as string[]
  );
  socket.binaryType = "arraybuffer";
  let isOver = false;
  let isReady = false;
  let isPickedUp = false;
  /** Both ends can hear: a word before that is lost. */
  const begin = () => {
    if (isReady && isPickedUp && !isOver) on.answered();
  };
  let asking: ReturnType<typeof setInterval> | null = null;
  const stopAsking = () => {
    if (asking) clearInterval(asking);
    asking = null;
  };
  const over = () => {
    if (isOver) return;
    isOver = true;
    stopAsking();
    on.ended();
  };
  socket.onopen = () => socket.send(token);
  socket.onclose = over;
  socket.onerror = over;
  socket.onmessage = ({ data }) => {
    if (typeof data === "string") {
      isReady = true;
      begin();
    } else on.heard(samplesOf(new Uint8Array(data as ArrayBuffer)));
  };
  const isUp = (now?: string) => now === "connecting" || now === "active";
  // One of theirs that we answer is up already.
  if (isUp(state)) isPickedUp = true;
  // Otherwise it says when someone picked up only if it is asked.
  else {
    let isAsked = false;
    asking = setInterval(async () => {
      if (isAsked) return;
      isAsked = true;
      const status = await call<TStatus>("GET", "/call/status", {
        deviceId,
      }).catch(() => null);
      isAsked = false;
      if (!asking || !status || status.call_id !== id) return;
      if (isUp(status.state)) {
        stopAsking();
        isPickedUp = true;
        begin();
      } else if (status.state === "ended") over();
    }, ASK_MS);
  }
  return {
    isSteady: true,
    say: (frame) => {
      if (isReady && !isOver) socket.send(bytesOf(frame));
    },
    hangUp: async () => {
      await call("POST", "/call/hangup", { deviceId, body: { call_id: id } })
        .catch(() => undefined)
        .finally(() => socket.close());
    },
  };
}

/** Rings them. Resolves to the call's ID and our end of it. */
export async function place(
  from: string,
  to: string,
  on: TLineHandlers
): Promise<{ id: string; line: TLine }> {
  const { deviceId } = deviceOf(from);
  const status = await call<TStatus>("POST", "/call/start", {
    deviceId,
    body: { target: to, browser_audio: true },
  });
  const line = await attach(deviceId, status, on);
  return { id: status.call_id as string, line };
}

export async function answer(
  from: string,
  id: string,
  on: TLineHandlers
): Promise<TLine> {
  const { deviceId } = deviceOf(from);
  const status = await call<TStatus>("POST", "/call/answer", {
    deviceId,
    body: { call_id: id, browser_audio: true },
  });
  return attach(deviceId, status, on);
}

export async function decline(from: string, id: string, caller: string) {
  const { deviceId } = deviceOf(from);
  await call("POST", "/call/reject", {
    deviceId,
    body: { call_id: id, caller_jid: caller },
  });
}
