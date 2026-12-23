import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { needSetting } from "./settings";

function key(): Buffer {
  const text = needSetting("SESSION_ENCRYPTION_KEY");
  if (!/^[0-9a-f]{64}$/i.test(text))
    throw new Error("SESSION_ENCRYPTION_KEY needs 64 hexadecimal characters");
  return Buffer.from(text, "hex");
}

/** AES-256-GCM. `purpose` is part of the seal, so something sealed for one place cannot be used in another. */
export function seal(value: unknown, purpose: string): Buffer {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce);
  cipher.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]);
}
/** The value again, or an error when a single bit was changed. */
export function unseal<T>(sealed: Buffer, purpose: string): T {
  if (sealed.length < 29) throw new Error("This is not a sealed value");
  const decipher = createDecipheriv("aes-256-gcm", key(), sealed.subarray(0, 12));
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(sealed.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString()) as T;
}
export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
export const randomText = (bytes = 32) => randomBytes(bytes).toString("base64url");
/** Tells two people apart without saying who they are. */
export const fingerprint = ({ issuer, subject }: { issuer: string; subject: string }) =>
  sha256(`${issuer} ${subject}`).slice(0, 16);
