/**
 * The two ends of a call in the browser, away from the page's own thread: what
 * the microphone hears in frames of 60 ms at 16 kHz, and what comes back, played
 * without gaps. The context may run at another rate; both change it themselves.
 */
const RATE = 16000;
const FRAME = 960;

class Microphone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Int16Array(FRAME);
    this.filled = 0;
    this.step = RATE / sampleRate;
    this.position = 0;
    this.sum = 0;
    this.count = 0;
    this.isMuted = false;
    this.port.onmessage = ({ data }) => {
      this.isMuted = data.muted;
    };
  }

  process([input]) {
    const samples = input[0];
    if (!samples) return true;
    for (const sample of samples) {
      // Everything between two steps counts for the one it ends in.
      this.sum += sample;
      this.count++;
      this.position += this.step;
      while (this.position >= 1) {
        this.position -= 1;
        const value = this.isMuted ? 0 : this.sum / this.count;
        this.frame[this.filled++] = Math.max(-1, Math.min(1, value)) * 32767;
        this.sum = sample;
        this.count = 1;
        if (this.filled === FRAME) {
          this.port.postMessage(this.frame.slice().buffer);
          this.filled = 0;
        }
      }
    }
    return true;
  }
}

/** Enough in hand that one late frame is not heard, and no more than that. */
const START_WITH = RATE * 0.12;
const MOST = RATE * 0.6;

class Speaker extends AudioWorkletProcessor {
  constructor() {
    super();
    this.queue = [];
    this.waiting = 0;
    this.isPlaying = false;
    this.at = 0;
    this.step = RATE / sampleRate;
    this.port.onmessage = ({ data }) => {
      const pcm = new Int16Array(data);
      this.queue.push(pcm);
      this.waiting += pcm.length;
      while (this.waiting > MOST && this.queue.length > 1) {
        this.waiting -= this.queue.shift().length;
        this.at = 0;
      }
      if (this.waiting >= START_WITH) this.isPlaying = true;
    };
  }

  process(_, [output]) {
    const channel = output[0];
    for (let i = 0; i < channel.length; i++) {
      channel[i] = this.isPlaying ? this.next() : 0;
    }
    for (let i = 1; i < output.length; i++) output[i].set(channel);
    return true;
  }

  next() {
    let first = this.queue[0];
    while (first && this.at >= first.length) {
      this.at -= first.length;
      this.waiting -= first.length;
      this.queue.shift();
      first = this.queue[0];
    }
    if (!first) {
      this.isPlaying = false;
      this.at = 0;
      return 0;
    }
    const index = Math.floor(this.at);
    const after =
      index + 1 < first.length ? first[index + 1] : (this.queue[1]?.[0] ?? 0);
    const part = this.at - index;
    this.at += this.step;
    return (first[index] * (1 - part) + after * part) / 32768;
  }
}

registerProcessor("palaloe-microphone", Microphone);
registerProcessor("palaloe-speaker", Speaker);
