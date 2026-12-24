import { audioContext, bell, soundBus } from "./audio";
import { readNotificationPrefs } from "./notification-prefs";

export type SoundEffect = "escalation" | "messageSent" | "delivered";

const C6 = 1046.5;
const E6 = 1318.51;
const G6 = 1567.98;

function whoosh(audio: AudioContext, out: AudioNode, at: number) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(520, at);
  osc.frequency.exponentialRampToValueAtTime(1040, at + 0.09);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.12, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + 0.2);
}

function tick(audio: AudioContext, out: AudioNode, at: number) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "triangle";
  osc.frequency.value = 2600;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.08, at + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + 0.04);
}

// Plays only once the page has already been interacted with — sound effects never force audio on.
export function playSound(effect: SoundEffect) {
  if (!readNotificationPrefs().sounds) return;
  const audio = audioContext();
  if (!audio || audio.state !== "running") return;

  const at = audio.currentTime + 0.02;
  const bus = soundBus(
    audio,
    effect === "delivered" || effect === "messageSent" ? 0.7 : 0.9,
    effect === "delivered" ? 0 : 0.2,
  );

  switch (effect) {
    case "escalation":
      bell(audio, bus, at, C6, 0.16, 0.9);
      bell(audio, bus, at + 0.1, E6, 0.16, 0.9);
      bell(audio, bus, at + 0.2, G6, 0.18, 1.3);
      break;
    case "messageSent":
      whoosh(audio, bus, at);
      break;
    case "delivered":
      tick(audio, bus, at);
      tick(audio, bus, at + 0.075);
      break;
  }

  setTimeout(() => bus.disconnect(), 2500);
}
