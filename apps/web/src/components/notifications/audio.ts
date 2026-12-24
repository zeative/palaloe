// One shared Web Audio context for the ringtone and sound effects, so every sound comes from the same palette.

let ctx: AudioContext | null = null;

export function audioContext(): AudioContext | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  ctx ??= new AudioContext();
  return ctx;
}

// Browsers keep audio suspended until the page has seen a click or key press.
export function unlockAudio() {
  const audio = audioContext();
  if (audio && audio.state === "suspended") void audio.resume().catch(() => {});
}

export function roomReverb(audio: AudioContext, seconds = 1.8): ConvolverNode {
  const length = Math.floor(audio.sampleRate * seconds);
  const impulse = audio.createBuffer(2, length, audio.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++)
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
  }
  const convolver = audio.createConvolver();
  convolver.buffer = impulse;
  return convolver;
}

// Sine plus quiet upper partials, fast attack and long decay: rings like a small bell, not a beep.
const PARTIALS: [ratio: number, share: number][] = [
  [1, 1],
  [2, 0.22],
  [3.01, 0.07],
];

export function bell(
  audio: AudioContext,
  out: AudioNode,
  at: number,
  frequency: number,
  peak = 0.2,
  decay = 1.4,
) {
  for (const [ratio, share] of PARTIALS) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency * ratio;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak * share, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + decay + 0.1);
  }
}

/** A gain node wired dry + a little reverb, glued by a soft compressor; disconnect it once the sound has finished. */
export function soundBus(
  audio: AudioContext,
  volume: number,
  wetLevel = 0.2,
): GainNode {
  const bus = audio.createGain();
  bus.gain.value = volume;
  const glue = audio.createDynamicsCompressor();
  glue.threshold.value = -18;
  glue.ratio.value = 3;
  glue.attack.value = 0.01;
  glue.release.value = 0.25;
  const wet = audio.createGain();
  wet.gain.value = wetLevel;
  bus.connect(glue);
  bus.connect(roomReverb(audio)).connect(wet).connect(glue);
  glue.connect(audio.destination);
  return bus;
}

// Round sub bass with its octave on top, so it still reads on laptop speakers that can't reproduce the fundamental.
export function bass(
  audio: AudioContext,
  out: AudioNode,
  at: number,
  frequency: number,
  peak = 0.35,
  decay = 1.1,
) {
  const lowpass = audio.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 420;
  lowpass.connect(out);
  for (const [ratio, share, type] of [
    [1, 1, "sine"],
    [2, 0.35, "triangle"],
  ] as const) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency * ratio * 1.03, at);
    // A tiny downward pitch glide gives the note a soft "thump" instead of a flat hum.
    osc.frequency.exponentialRampToValueAtTime(frequency * ratio, at + 0.08);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak * share, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(gain).connect(lowpass);
    osc.start(at);
    osc.stop(at + decay + 0.1);
  }
}

// Warm chord bed: slightly detuned saws behind a lowpass, slow swell in and out.
export function pad(
  audio: AudioContext,
  out: AudioNode,
  at: number,
  frequencies: number[],
  duration: number,
  peak = 0.05,
) {
  const lowpass = audio.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.setValueAtTime(700, at);
  lowpass.frequency.linearRampToValueAtTime(1500, at + duration * 0.5);
  lowpass.Q.value = 0.7;
  const env = audio.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.linearRampToValueAtTime(peak, at + 0.35);
  env.gain.setValueAtTime(peak, at + duration - 0.6);
  env.gain.exponentialRampToValueAtTime(0.0001, at + duration + 0.8);
  lowpass.connect(env).connect(out);
  for (const frequency of frequencies) {
    for (const detune of [-7, 7]) {
      const osc = audio.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = frequency;
      osc.detune.value = detune;
      osc.connect(lowpass);
      osc.start(at);
      osc.stop(at + duration + 0.9);
    }
  }
}

/** Soft dark echo; route bells into the returned node. */
export function echo(
  audio: AudioContext,
  out: AudioNode,
  time = 0.3,
  feedback = 0.32,
): AudioNode {
  const input = audio.createGain();
  const delay = audio.createDelay(1);
  delay.delayTime.value = time;
  const damp = audio.createBiquadFilter();
  damp.type = "lowpass";
  damp.frequency.value = 2200;
  const loop = audio.createGain();
  loop.gain.value = feedback;
  const send = audio.createGain();
  send.gain.value = 0.35;
  input.connect(out);
  input.connect(delay);
  delay.connect(damp).connect(loop).connect(delay);
  damp.connect(send).connect(out);
  return input;
}
