import { CALL_FRAME, CALL_RATE } from "@palaloe/contracts";
import { resampler, samplesOf } from "./pcm";

/**
 * One end of a WebRTC call with nothing but sound in it: how WhatsApp's calls
 * reach a business through Meta. Meta's end has a public address, so ours only
 * has to be able to send UDP out.
 */

const OPUS_RATE = 48_000;
/** Opus goes out 20 ms at a time. */
const PACKET = OPUS_RATE / 50;
const CONNECT_MS = 20_000;

export type TPeer = {
  /** For a call of ours, and then what they answered. */
  offer: () => Promise<string>;
  accept: (answer: string) => Promise<void>;
  /** For a call of theirs. */
  answer: (offer: string) => Promise<string>;
  /** One frame of a call (see the contracts). */
  say: (frame: Int16Array) => void;
  close: () => void;
};

export async function openPeer(on: {
  heard: (frame: Int16Array) => void;
  connected: () => void;
  lost: () => void;
}): Promise<TPeer> {
  // Neither is loaded before the first call.
  const [
    { MediaStreamTrack, RTCPeerConnection, RTCRtpCodecParameters, ...rtp },
    { Encoder, Decoder },
  ] = await Promise.all([
    import("werift"),
    import("@evan/opus/wasm/index.mjs"),
  ]);
  const opus = {
    encoder: new Encoder({
      channels: 1,
      sample_rate: OPUS_RATE,
      application: "voip",
    }),
    decoder: new Decoder({ channels: 1, sample_rate: OPUS_RATE }),
    up: resampler(CALL_RATE, OPUS_RATE),
    down: resampler(OPUS_RATE, CALL_RATE),
  };
  const pc = new RTCPeerConnection({
    iceServers: [],
    codecs: {
      audio: [
        new RTCRtpCodecParameters({
          mimeType: "audio/opus",
          clockRate: OPUS_RATE,
          channels: 2,
          payloadType: 111,
          parameters: "minptime=10;useinbandfec=1",
        }),
      ],
      video: [],
    },
  });
  const track = new MediaStreamTrack({ kind: "audio" });
  const transceiver = pc.addTransceiver(track, { direction: "sendrecv" });

  let isClosed = false;
  let isConnected = false;
  const giveUp = setTimeout(() => {
    if (!isConnected) lose();
  }, CONNECT_MS);
  function lose() {
    if (isClosed) return;
    close();
    on.lost();
  }
  function close() {
    isClosed = true;
    clearTimeout(giveUp);
    void pc.close();
  }
  pc.connectionStateChange.subscribe((state) => {
    if (state === "connected" && !isConnected) {
      isConnected = true;
      on.connected();
    } else if (state === "failed" || state === "closed") lose();
  });

  let heard = new Int16Array(0);
  transceiver.onTrack.subscribe((remote) =>
    remote.onReceiveRtp.subscribe((packet) => {
      if (packet.payload.length === 0) return;
      let pcm: Int16Array;
      try {
        pcm = opus.down(samplesOf(opus.decoder.decode(packet.payload)));
      } catch {
        return; // a damaged packet
      }
      const all = new Int16Array(heard.length + pcm.length);
      all.set(heard);
      all.set(pcm, heard.length);
      let at = 0;
      for (; at + CALL_FRAME <= all.length; at += CALL_FRAME) {
        on.heard(all.slice(at, at + CALL_FRAME));
      }
      heard = all.slice(at);
    })
  );

  /** Every way to reach us has to be in it: nothing is added to it later. */
  const described = async () => {
    if (pc.iceGatheringState !== "complete") {
      await Promise.race([
        pc.iceGatheringStateChange.watch((state) => state === "complete"),
        Bun.sleep(2_000),
      ]);
    }
    return pc.localDescription?.sdp ?? "";
  };

  const ssrc = crypto.getRandomValues(new Uint32Array(1))[0] as number;
  let sequence = 0;
  let timestamp = 0;
  let rest = new Int16Array(0);
  return {
    async offer() {
      await pc.setLocalDescription(await pc.createOffer());
      return described();
    },
    accept: async (sdp) => {
      await pc.setRemoteDescription({ type: "answer", sdp });
    },
    async answer(sdp) {
      await pc.setRemoteDescription({ type: "offer", sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      return described();
    },
    say(frame) {
      if (isClosed || !isConnected) return;
      const pcm = opus.up(frame);
      const all = new Int16Array(rest.length + pcm.length);
      all.set(rest);
      all.set(pcm, rest.length);
      let at = 0;
      for (; at + PACKET <= all.length; at += PACKET) {
        const header = new rtp.RtpHeader({
          payloadType: 111,
          sequenceNumber: sequence & 0xffff,
          timestamp: timestamp >>> 0,
          ssrc,
          marker: sequence === 0,
        });
        sequence++;
        timestamp += PACKET;
        const payload = opus.encoder.encode(all.slice(at, at + PACKET));
        track.writeRtp(new rtp.RtpPacket(header, Buffer.from(payload)));
      }
      rest = all.slice(at);
    },
    close,
  };
}
