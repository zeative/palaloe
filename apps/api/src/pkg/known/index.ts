import { connect } from "node:net";
import type { FILE_DETECTORS } from "@palaloe/contracts";
import { env } from "$pkg/config";

/**
 * Those who have a list of known malware, which Palaloe has not. Two of them are
 * told the fingerprint of a file and nothing of what is in it; ClamAV runs beside
 * us and reads the file itself.
 */

export type TFileSource = (typeof FILE_DETECTORS)[number];

/** Null: they do not know it. That is all it says, and never that it is safe. */
export type TKnownFile = {
  verdict: "dangerous" | "suspect";
  /** What they call it. */
  name?: string;
} | null;

type TAsked = { bytes: Uint8Array; hash: string };

const ASK_MS = 6_000;
const SCAN_MS = 60_000;

const fingerprint = (bytes: Uint8Array) =>
  new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

/** Null for a 404: nobody there has seen it. */
async function find(
  url: string,
  headers: Record<string, string> = {}
): Promise<Record<string, unknown> | null> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": "file-check/1.0", ...headers },
      signal: AbortSignal.timeout(ASK_MS),
      redirect: "error",
    });
  } catch {
    throw new Error("It did not answer");
  }
  if (response.status === 404) return null;
  if (response.status === 401 || response.status === 403) {
    throw new Error("It refused the key");
  }
  if (response.status === 429) {
    throw new Error("It has had enough questions for now");
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok || typeof json !== "object" || json === null) {
    throw new Error(`It answered HTTP ${response.status}`);
  }
  return json as Record<string, unknown>;
}

const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>(
    (inner, name) =>
      typeof inner === "object" && inner !== null
        ? (inner as Record<string, unknown>)[name]
        : undefined,
    value
  );
const text = (value: unknown) =>
  typeof value === "string" && value ? value.slice(0, 120) : undefined;

/** https://docs.clamav.net/manual/Usage/Scanning.html#clamd */
function clamd(command: string, bytes?: Uint8Array): Promise<string> {
  const [host = "clamav", port = "3310"] = env.CLAMAV_HOST.split(":");
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port: Number(port) });
    let answer = "";
    const late = setTimeout(
      () => socket.destroy(new Error("It did not answer")),
      bytes ? SCAN_MS : ASK_MS
    );
    socket.on("connect", () => {
      socket.write(`z${command}\0`);
      if (!bytes) return;
      // In pieces, each with its length before it; an empty one is the end.
      const PIECE = 256 * 1024;
      for (let from = 0; from < bytes.length; from += PIECE) {
        const piece = bytes.subarray(from, from + PIECE);
        const length = Buffer.alloc(4);
        length.writeUInt32BE(piece.length);
        socket.write(length);
        socket.write(piece);
      }
      socket.write(Buffer.alloc(4));
    });
    socket.on("data", (piece) => {
      answer += piece.toString("latin1");
      if (answer.includes("\0")) socket.end();
    });
    socket.on("error", reject);
    socket.on("close", () => {
      clearTimeout(late);
      if (answer) resolve((answer.split("\0")[0] ?? "").trim());
      else reject(new Error("It did not answer"));
    });
  });
}

/** Every scanner knows it, and it does nothing. */
const TEST_HASH =
  "275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f";

const SOURCES: Record<
  TFileSource,
  {
    ask: (file: TAsked, key: string) => Promise<TKnownFile>;
    /** Throws why it cannot be asked. */
    check: (key: string) => Promise<unknown>;
  }
> = {
  clamav: {
    async check() {
      const said = await clamd("PING").catch(() => {
        throw new Error(
          "It is not running. Put COMPOSE_PROFILES=antivirus in .env, start again, and give it ten minutes."
        );
      });
      if (said !== "PONG") throw new Error("It answered with something else");
    },
    async ask({ bytes }) {
      const said = await clamd("INSTREAM", bytes);
      const name = /^stream: (.+) FOUND$/.exec(said)?.[1];
      if (!name) return null;
      // Unwanted, or a guess: not on the list of what is known.
      const isGuess = /^(PUA|Heuristics)\./.test(name);
      return {
        verdict: isGuess ? "suspect" : "dangerous",
        name: name.slice(0, 120),
      };
    },
  },
  /** https://www.circl.lu/services/hashlookup/ */
  circl: {
    check: () => find(`https://hashlookup.circl.lu/lookup/sha256/${TEST_HASH}`),
    async ask({ hash }) {
      const known = await find(
        `https://hashlookup.circl.lu/lookup/sha256/${hash}`
      );
      // It lists good files too, and one can be on both lists.
      return known && "KnownMalicious" in known
        ? { verdict: "dangerous" }
        : null;
    },
  },
  /** https://docs.virustotal.com/reference/file-info */
  virustotal: {
    check: (key) =>
      find(`https://www.virustotal.com/api/v3/files/${TEST_HASH}`, {
        "x-apikey": key,
      }),
    async ask({ hash }, key) {
      const known = await find(
        `https://www.virustotal.com/api/v3/files/${hash}`,
        { "x-apikey": key }
      );
      const about = at(known, "data", "attributes");
      const count = Number(at(about, "last_analysis_stats", "malicious")) || 0;
      if (count === 0) return null;
      return {
        // One of seventy is mistaken now and then.
        verdict: count >= 3 ? "dangerous" : "suspect",
        name: text(
          at(about, "popular_threat_classification", "suggested_threat_label")
        ),
      };
    },
  },
};

export const askAbout = (source: TFileSource, bytes: Uint8Array, key = "") =>
  SOURCES[source].ask({ bytes, hash: fingerprint(bytes) }, key);
export const checkSource = (source: TFileSource, key = "") =>
  SOURCES[source].check(key);
