import { create } from "zustand";
import { resolveWsTarget } from "./ws";
import { t } from "@/i18n";

/**
 * The sound of the one call someone here is on: from the microphone to the
 * server, and back to their ears. It outlives whatever page they are on.
 */
export const useOnCall = create<{
  id: string | null;
  isMuted: boolean;
  /** The connection dropped, and is being made again. */
  isLost: boolean;
}>()(() => ({ id: null, isMuted: false, isLost: false }));

type TSound = {
  context: AudioContext;
  stream: MediaStream;
  microphone: AudioWorkletNode;
  speaker: AudioWorkletNode;
};
let sound: TSound | null = null;
let socket: WebSocket | null = null;

const AGAIN_MS = 1_000;

/** Asks for the microphone and gets everything ready. In words when it cannot. */
export async function openMicrophone(): Promise<void> {
  if (sound) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(t("Calls need an https:// address: browsers insist on it"));
  }
  const stream = await navigator.mediaDevices
    .getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    })
    .catch(({ name }: DOMException) => {
      throw new Error(
        name === "NotAllowedError"
          ? t("Allow the microphone in your browser to call")
          : t("No microphone was found"),
      );
    });
  const context = new AudioContext({ latencyHint: "interactive" });
  try {
    await context.audioWorklet.addModule("/call-audio.js");
    const microphone = new AudioWorkletNode(context, "palaloe-microphone", {
      numberOfOutputs: 0,
    });
    const speaker = new AudioWorkletNode(context, "palaloe-speaker", {
      numberOfInputs: 0,
      outputChannelCount: [1],
    });
    context.createMediaStreamSource(stream).connect(microphone);
    speaker.connect(context.destination);
    await context.resume();
    sound = { context, stream, microphone, speaker };
  } catch {
    for (const track of stream.getTracks()) track.stop();
    void context.close();
    throw new Error(t("This browser cannot make calls"));
  }
}

/** Puts the microphone and the ears on a call. */
export async function speak(id: string): Promise<void> {
  useOnCall.setState({ id, isMuted: false, isLost: false });
  await connect(id);
}

async function connect(id: string) {
  const target = await resolveWsTarget();
  // Hung up in the meantime.
  if (useOnCall.getState().id !== id || !sound) return;
  if (target.status !== "ok") return again(id);
  const next = new WebSocket(`${target.url}&call=${encodeURIComponent(id)}`);
  next.binaryType = "arraybuffer";
  const { microphone, speaker } = sound;
  next.onopen = () => {
    useOnCall.setState({ isLost: false });
    microphone.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      if (next.readyState === WebSocket.OPEN) next.send(data);
    };
  };
  next.onmessage = ({ data }: MessageEvent<ArrayBuffer>) =>
    speaker.port.postMessage(data, [data]);
  next.onclose = ({ code }) => {
    if (socket !== next) return;
    // The server says when a call is over; anything else was the connection.
    if (code === 1000) hangUp();
    else again(id);
  };
  socket = next;
}

function again(id: string) {
  if (useOnCall.getState().id !== id) return;
  useOnCall.setState({ isLost: true });
  setTimeout(() => {
    if (useOnCall.getState().id === id) void connect(id);
  }, AGAIN_MS);
}

export function mute(isMuted: boolean) {
  sound?.microphone.port.postMessage({ muted: isMuted });
  useOnCall.setState({ isMuted });
}

/** Lets go of the microphone at once: its light has to go out. */
export function hangUp() {
  useOnCall.setState({ id: null, isMuted: false, isLost: false });
  const last = socket;
  socket = null;
  last?.close(1000);
  if (!sound) return;
  for (const track of sound.stream.getTracks()) track.stop();
  void sound.context.close();
  sound = null;
}
