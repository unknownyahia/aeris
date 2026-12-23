// The file of a backup: encrypted, so it may lie anywhere, and sealed, so a single changed byte is noticed.
//
//   AERIS-BACKUP 1
//   {"made": "...", "key": "3fa1...", "salt": "..."}
//   then blocks of at most 1 MB, each one with AES-256-GCM: four bytes with its length, then the block with its seal
//
// Every file has an own key, worked out from the key of this AERIS and a random salt. The number of a block and the mark
// of the last one are part of its seal, so blocks cannot be exchanged, left out or cut off.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import fs from "node:fs/promises";

const first = "AERIS-BACKUP 1\n";
const block = 1024 * 1024;
const sealLength = 16;

/** Something is wrong with the file or the key. The sentence is for people. */
export class BackupProblem extends Error {}

export const newKey = () => randomBytes(32).toString("hex");
/** A name for a key that tells nothing about it. */
export const nameOfKey = (key) => createHash("sha256").update(`name of ${key}`).digest("hex").slice(0, 8);
/** The key as people write it down: 16 groups of four signs. Reading it back forgives spaces, dashes and capitals. */
export const written = (key) => key.match(/.{4}/g).join("-");
export function readKey(text) {
  const key = text.toLowerCase().replace(/[^0-9a-z]/g, "");
  if (!/^[0-9a-f]{64}$/.test(key)) throw new BackupProblem("This is not a key of AERIS. It has 16 groups of four signs, 0 to 9 and a to f.");
  return key;
}

const keyOfFile = (key, salt) => Buffer.from(hkdfSync("sha256", Buffer.from(key, "hex"), Buffer.from(salt, "hex"), "aeris backup 1", 32));
function number(n, last) {
  const nonce = Buffer.alloc(12);
  nonce.writeBigUInt64BE(BigInt(n), 3);
  nonce[11] = last ? 1 : 0;
  return nonce;
}
const kinds = { name: 1, data: 2, end: 3 };
function frame(kind, body = Buffer.alloc(0)) {
  const head = Buffer.alloc(5);
  head[0] = kinds[kind];
  head.writeUInt32BE(body.length, 1);
  return Buffer.concat([head, body]);
}

/** Writes a file. `parts` is a list of { name, from }, and `from` gives buffers one after another. */
export async function seal(file, key, parts, { made = new Date() } = {}) {
  const salt = randomBytes(32).toString("hex");
  const head = Buffer.from(`${first}${JSON.stringify({ made: made.toISOString(), key: nameOfKey(key), salt })}\n`);
  const secret = keyOfFile(key, salt);
  const about = createHash("sha256").update(head).digest();
  const out = await fs.open(file, "wx", 0o600);
  const sum = createHash("sha256");
  let [size, count, waiting] = [0, 0, Buffer.alloc(0)];
  const write = async (bytes) => {
    sum.update(bytes);
    size += bytes.length;
    await out.writeFile(bytes);
  };
  const close = async (bytes, last) => {
    const cipher = createCipheriv("aes-256-gcm", secret, number(count++, last));
    cipher.setAAD(about);
    const body = Buffer.concat([cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    await write(Buffer.concat([length, body]));
  };
  const put = async (bytes) => {
    waiting = waiting.length ? Buffer.concat([waiting, bytes]) : bytes;
    while (waiting.length > block) {
      await close(waiting.subarray(0, block), false);
      waiting = waiting.subarray(block);
    }
  };
  try {
    await write(head);
    for (const { name, from } of parts) {
      await put(frame("name", Buffer.from(name)));
      for await (const bytes of from) if (bytes.length) await put(frame("data", Buffer.from(bytes)));
      await put(frame("end"));
    }
    await close(waiting, true);
    await out.sync();
  } finally {
    await out.close();
  }
  return { size, sha256: sum.digest("hex") };
}

/** The first lines of a file, which anybody may read: when it was made, and the name of its key. */
export async function look(file) {
  let handle;
  try {
    handle = await fs.open(file, "r");
  } catch {
    throw new BackupProblem(`There is no file at ${file}`);
  }
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(1024), 0, 1024, 0);
    const text = buffer.subarray(0, bytesRead).toString("latin1");
    const end = text.indexOf("\n", first.length);
    if (!text.startsWith(first) || end < 0) throw new BackupProblem("This is not a backup of AERIS.");
    const head = text.slice(0, end + 1);
    try {
      const { made, key, salt } = JSON.parse(head.slice(first.length));
      if (!/^[0-9a-f]{64}$/.test(salt) || Number.isNaN(Date.parse(made))) throw new Error();
      return { made: new Date(made), key, salt, head: Buffer.from(head, "latin1") };
    } catch {
      throw new BackupProblem("The backup is damaged: its first lines were changed. Use another copy.");
    }
  } finally {
    await handle.close();
  }
}

/** Gives the parts back as { name } , { bytes } and { end: true }, one after another. Throws at the first wrong byte. */
export async function* unseal(file, key) {
  const { salt, head, key: name } = await look(file);
  if (name !== nameOfKey(key)) throw new BackupProblem(`This backup was made with another key (${name}). This one is ${nameOfKey(key)}.`);
  const secret = keyOfFile(key, salt);
  const about = createHash("sha256").update(head).digest();
  const handle = await fs.open(file, "r");
  const read = async (length, at) => {
    const bytes = Buffer.alloc(length);
    let got = 0;
    while (got < length) {
      const { bytesRead } = await handle.read(bytes, got, length - got, at + got);
      if (!bytesRead) throw new BackupProblem("The backup is not complete: the end is missing. Use another copy.");
      got += bytesRead;
    }
    return bytes;
  };
  try {
    const { size } = await handle.stat();
    let [at, count, waiting, last] = [head.length, 0, Buffer.alloc(0), false];
    while (!last) {
      const length = (await read(4, at)).readUInt32BE();
      if (length < sealLength || length > block + sealLength) throw new BackupProblem("The backup is damaged. Use another copy.");
      const body = await read(length, at + 4);
      at += 4 + length;
      last = at === size;
      const cipher = createDecipheriv("aes-256-gcm", secret, number(count++, last));
      cipher.setAAD(about);
      cipher.setAuthTag(body.subarray(length - sealLength));
      let bytes;
      try {
        bytes = Buffer.concat([cipher.update(body.subarray(0, length - sealLength)), cipher.final()]);
      } catch {
        throw new BackupProblem("The backup is damaged, or somebody has changed it. Use another copy.");
      }
      waiting = waiting.length ? Buffer.concat([waiting, bytes]) : bytes;
      while (waiting.length >= 5 && waiting.length >= 5 + waiting.readUInt32BE(1)) {
        const [kind, end] = [waiting[0], 5 + waiting.readUInt32BE(1)];
        const content = waiting.subarray(5, end);
        waiting = waiting.subarray(end);
        if (kind === kinds.name) yield { name: content.toString() };
        else if (kind === kinds.data) yield { bytes: content };
        else yield { end: true };
      }
    }
  } finally {
    await handle.close();
  }
}

/** Reads everything once without using it, and returns the small parts that were asked for. */
export async function check(file, key, wanted = []) {
  const [found, parts] = [{}, []];
  let name;
  for await (const step of unseal(file, key)) {
    if (step.name) parts.push((name = step.name));
    else if (step.bytes && wanted.includes(name)) found[name] = Buffer.concat([found[name] ?? Buffer.alloc(0), step.bytes]);
  }
  return { parts, found };
}
