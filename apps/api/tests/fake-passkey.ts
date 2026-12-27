import {
  createHash,
  createSign,
  generateKeyPairSync,
  type KeyObject,
  randomBytes,
} from "node:crypto";
import type { TPasskeyAnswer, TPasskeyAsk } from "@palaloe/contracts";

/**
 * A phone that keeps passkeys: makes a real key, and signs what a browser would have
 * it sign. Only what WebAuthn asks of ES256 with attestation "none" is here.
 */

const sha256 = (data: string | Uint8Array) =>
  createHash("sha256").update(data).digest();
const b64 = (data: Uint8Array | string) =>
  Buffer.from(data as string).toString("base64url");

type TCbor = number | string | Uint8Array | Map<TCbor, TCbor>;
function cbor(value: TCbor): Buffer {
  const head = (type: number, n: number) =>
    n < 24
      ? Buffer.from([(type << 5) | n])
      : n < 256
        ? Buffer.from([(type << 5) | 24, n])
        : Buffer.from([(type << 5) | 25, n >> 8, n & 255]);
  if (typeof value === "number") {
    return value >= 0 ? head(0, value) : head(1, -1 - value);
  }
  if (typeof value === "string") {
    const text = Buffer.from(value);
    return Buffer.concat([head(3, text.length), text]);
  }
  if (value instanceof Map) {
    return Buffer.concat([
      head(5, value.size),
      ...[...value].flatMap(([key, one]) => [cbor(key), cbor(one)]),
    ]);
  }
  return Buffer.concat([head(2, value.length), value]);
}

const PRESENT = 0x01;
const VERIFIED = 0x04;
const HAS_KEY = 0x40;

export class FakePhone {
  id = randomBytes(16);
  private key: KeyObject;
  private publicKey: { x: string; y: string };
  /** Whether it looked at a finger or a face. */
  isUnlocked = true;

  constructor(readonly origin: string) {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "P-256",
    });
    this.key = privateKey;
    this.publicKey = publicKey.export({ format: "jwk" }) as {
      x: string;
      y: string;
    };
  }

  private data(rpId: string, extra?: Uint8Array) {
    const flags =
      PRESENT | (this.isUnlocked ? VERIFIED : 0) | (extra ? HAS_KEY : 0);
    return Buffer.concat([
      sha256(rpId),
      Buffer.from([flags, 0, 0, 0, 0]),
      extra ?? Buffer.alloc(0),
    ]);
  }

  private answer(ticket: string, response: Record<string, unknown>) {
    return {
      ticket,
      credential: {
        id: b64(this.id),
        rawId: b64(this.id),
        type: "public-key",
        clientExtensionResults: {},
        response,
      },
    } as unknown as TPasskeyAnswer;
  }

  private said(type: string, options: Record<string, unknown>) {
    return Buffer.from(
      JSON.stringify({
        type,
        challenge: options.challenge,
        origin: this.origin,
        crossOrigin: false,
      })
    );
  }

  /** `navigator.credentials.create` */
  make({ ticket, options }: TPasskeyAsk, aaguid = randomBytes(16)) {
    const clientData = this.said("webauthn.create", options);
    const { id: rpId } = options.rp as { id: string };
    const publicKey = cbor(
      new Map<TCbor, TCbor>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(this.publicKey.x, "base64url")],
        [-3, Buffer.from(this.publicKey.y, "base64url")],
      ])
    );
    const length = Buffer.from([0, this.id.length]);
    const authData = this.data(
      rpId,
      Buffer.concat([aaguid, length, this.id, publicKey])
    );
    const attestation = cbor(
      new Map<TCbor, TCbor>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authData],
      ])
    );
    return this.answer(ticket, {
      clientDataJSON: b64(clientData),
      attestationObject: b64(attestation),
      transports: ["internal"],
    });
  }

  /** `navigator.credentials.get` */
  sign({ ticket, options }: TPasskeyAsk, rpId = options.rpId as string) {
    const clientData = this.said("webauthn.get", options);
    const authData = this.data(rpId);
    const signature = createSign("sha256")
      .update(Buffer.concat([authData, sha256(clientData)]))
      .sign(this.key);
    return this.answer(ticket, {
      clientDataJSON: b64(clientData),
      authenticatorData: b64(authData),
      signature: b64(signature),
    });
  }
}
