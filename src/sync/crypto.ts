import crypto from "node:crypto";

export interface EncryptedEnvelope {
  memloomEncrypted: 1;
  alg: "scrypt-aes-256-gcm";
  salt: string;
  iv: string;
  tag: string;
  ct: string;
}

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return crypto.scryptSync(passphrase, salt, 32, {
    N: 16384,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
}

export function encryptPayload(plaintextUtf8: string, passphrase: string): string {
  if (!passphrase) {
    throw new Error("E2EE passphrase is required when end-to-end encryption is enabled.");
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plaintextUtf8, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedEnvelope = {
    memloomEncrypted: 1,
    alg: "scrypt-aes-256-gcm",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ct: ct.toString("base64"),
  };
  return `${JSON.stringify(envelope, null, 2)}\n`;
}

export function decryptOrPassThrough(rawUtf8: string, passphrase?: string): string {
  const trimmed = rawUtf8.trim();
  if (!trimmed.startsWith("{")) return rawUtf8;

  let parsed: Partial<EncryptedEnvelope>;
  try {
    parsed = JSON.parse(trimmed) as Partial<EncryptedEnvelope>;
  } catch {
    return rawUtf8;
  }

  if (parsed.memloomEncrypted !== 1) {
    return rawUtf8;
  }

  if (!passphrase) {
    throw new Error("Remote record is E2EE encrypted, but no sync passphrase is configured on this device.");
  }
  if (!parsed.salt || !parsed.iv || !parsed.tag || !parsed.ct) {
    throw new Error("Malformed Memloom E2EE envelope.");
  }

  const salt = Buffer.from(parsed.salt, "base64");
  const iv = Buffer.from(parsed.iv, "base64");
  const tag = Buffer.from(parsed.tag, "base64");
  const ct = Buffer.from(parsed.ct, "base64");
  const key = deriveKey(passphrase, salt);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  try {
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
    return plain.toString("utf8");
  } catch {
    throw new Error("Failed to decrypt E2EE record: wrong passphrase or tampered ciphertext.");
  }
}
