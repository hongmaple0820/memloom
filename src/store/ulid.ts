import crypto from "node:crypto";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

let lastTime = 0;
let lastRandom = new Uint8Array(10);

function encodeTime(now: number, len: number): string {
  let t = now;
  let out = "";
  for (let i = len - 1; i >= 0; i--) {
    out = CROCKFORD[t % 32] + out;
    t = Math.floor(t / 32);
  }
  return out;
}

function encodeRandom(bytes: Uint8Array): string {
  // 80 bits -> 16 base32 chars
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const b of bytes) {
    buffer = (buffer << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD[(buffer >> bits) & 31];
    }
  }
  return out.slice(0, 16);
}

/**
 * Monotonic, lexicographically sortable 26-char Crockford Base32 ULID.
 * Zero external dependencies; ideal for conflict-free per-record filenames across devices.
 */
export function ulid(now = Date.now()): string {
  if (now === lastTime) {
    // Increment 80-bit random monotonically within the same millisecond
    for (let i = lastRandom.length - 1; i >= 0; i--) {
      if (lastRandom[i] < 255) {
        lastRandom[i]++;
        break;
      }
      lastRandom[i] = 0;
    }
  } else {
    lastTime = now;
    lastRandom = crypto.randomBytes(10);
  }
  return encodeTime(now, 10) + encodeRandom(lastRandom);
}

export function isValidRecordId(id: string): boolean {
  return /^[0-9A-Za-z_-]{6,64}$/.test(id);
}
