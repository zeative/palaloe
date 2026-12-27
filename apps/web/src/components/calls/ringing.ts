import { audioContext, bell, soundBus } from "@/components/notifications/audio";
import { readNotificationPrefs } from "@/components/notifications/notification-prefs";

/**
 * The sound of a phone, for as long as it rings: a chime for a call that comes
 * in, the tone of waiting for one that goes out. Returns how to stop it.
 */
export function ring(direction: "in" | "out"): () => void {
  if (direction === "in" && !readNotificationPrefs().sounds) return () => {};
  const audio = audioContext();
  if (!audio) return () => {};
  const bus = soundBus(audio, direction === "in" ? 0.9 : 0.35, 0.1);
  const play = () => {
    if (audio.state !== "running") return;
    const at = audio.currentTime + 0.02;
    if (direction === "in") {
      for (const [after, note] of [
        [0, 880],
        [0.18, 1108.7],
        [0.36, 1318.5],
        [0.9, 880],
        [1.08, 1108.7],
        [1.26, 1318.5],
      ])
        bell(audio, bus, at + after, note, 0.2, 0.5);
      return;
    }
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = 425;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.25, at + 0.03);
    gain.gain.setValueAtTime(0.25, at + 1);
    gain.gain.linearRampToValueAtTime(0, at + 1.03);
    tone.connect(gain).connect(bus);
    tone.start(at);
    tone.stop(at + 1.05);
  };
  play();
  const timer = setInterval(play, direction === "in" ? 3_000 : 4_000);
  return () => {
    clearInterval(timer);
    bus.disconnect();
  };
}
