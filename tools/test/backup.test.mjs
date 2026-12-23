import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { backup, compare, fill, open, tooMany } from "../lib/backup.mjs";
import { check, look, nameOfKey, newKey, readKey, seal, unseal, written } from "../lib/sealed-file.mjs";

const place = fs.mkdtempSync(path.join(os.tmpdir(), "aeris-backup-"));
test.after(() => fs.rmSync(place, { recursive: true, force: true }));
let n = 0;
const file = () => path.join(place, `${++n}.backup`);
async function* pieces(bytes, size = 70_000) {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}
async function collect(at, key) {
  const found = {};
  let name;
  for await (const step of unseal(at, key)) {
    if (step.name) found[(name = step.name)] = [];
    else if (step.bytes) found[name].push(Buffer.from(step.bytes));
  }
  return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, Buffer.concat(v)]));
}

test("What goes in comes out, whatever its size", async () => {
  const key = newKey();
  for (const size of [0, 1, 1024 * 1024 - 5, 1024 * 1024, 3_500_001]) {
    const [at, bytes] = [file(), randomBytes(size)];
    const { sha256, size: length } = await seal(at, key, [
      { name: "one", from: pieces(bytes) },
      { name: "two", from: [Buffer.from("second")] },
    ]);
    const found = await collect(at, key);
    assert.ok(found.one.equals(bytes), `size ${size}`);
    assert.equal(found.two.toString(), "second");
    const raw = fs.readFileSync(at);
    assert.equal(raw.length, length);
    assert.equal(createHash("sha256").update(raw).digest("hex"), sha256);
    if (size > 100) assert.equal(raw.indexOf(bytes.subarray(0, 32)), -1, "nothing can be read without the key");
  }
});

test("A wrong key is refused before anything is read", async () => {
  const [key, other, at] = [newKey(), newKey(), file()];
  await seal(at, key, [{ name: "one", from: [Buffer.from("x")] }]);
  await assert.rejects(check(at, other), /made with another key/);
  assert.equal((await look(at)).key, nameOfKey(key));
});

test("One changed byte is enough, wherever it is, and so is a missing end", async () => {
  const [key, at] = [newKey(), file()];
  await seal(at, key, [{ name: "one", from: pieces(randomBytes(2_200_000)) }]);
  const good = fs.readFileSync(at);
  const start = good.indexOf("\n", 20) + 1;
  for (const position of [3, 30, start - 10, start, start + 2, start + 5000, 1_500_000, good.length - 1]) {
    const bad = Buffer.from(good);
    bad[position] ^= 1;
    const other = file();
    fs.writeFileSync(other, bad);
    await assert.rejects(check(other, key), (problem) => problem.constructor.name === "BackupProblem", `byte ${position}`);
  }
  const block = 4 + good.readUInt32BE(start);
  const cut = file();
  for (const length of [good.length - 1, start + block, start + 2 * block, start]) {
    fs.writeFileSync(cut, good.subarray(0, length));
    await assert.rejects(check(cut, key), /not complete|damaged/, `cut at ${length}`);
  }
  // Two whole blocks in the wrong order.
  const swapped = Buffer.concat([good.subarray(0, start), good.subarray(start + block, start + 2 * block), good.subarray(start, start + block), good.subarray(start + 2 * block)]);
  fs.writeFileSync(cut, swapped);
  await assert.rejects(check(cut, key), /damaged/);
  await assert.rejects(look(path.join(place, "nothing")), /no file/);
  fs.writeFileSync(cut, "something else entirely, for example a photo of a drone");
  await assert.rejects(check(cut, key), /not a backup of AERIS/);
});

test("A key can be written down and typed again", () => {
  const key = newKey();
  assert.match(written(key), /^([0-9a-f]{4}-){15}[0-9a-f]{4}$/);
  assert.equal(readKey(` ${written(key).toUpperCase().replaceAll("-", " ")} `), key);
  for (const bad of ["", "1234", written(key).slice(0, -1), `${key}0`, key.replace(/^./, "g")]) assert.throws(() => readKey(bad), /not a key/);
});

test("Two whole days, seven days, four weeks and twelve months are kept, and other files are never touched", () => {
  const name = (date) => `aeris-${date.toISOString().replace(/[-:]|\.\d+/g, "")}.backup`;
  const from = Date.UTC(2026, 0, 1, 2);
  // Twice a day for 500 days.
  const all = Array.from({ length: 1000 }, (_, i) => name(new Date(from + i * 43_200_000)));
  const gone = new Set(tooMany([...all, "holiday.jpg", "aeris-old.backup"]));
  const kept = all.filter((x) => !gone.has(x));
  assert.ok(!gone.has("holiday.jpg") && !gone.has("aeris-old.backup"));
  assert.ok(kept.includes(all.at(-1)), "the newest one always stays");
  const day = (x) => x.slice(6, 14);
  assert.deepEqual(kept.slice(-4), all.slice(-4), "every one of the last two days, because yesterday may have been wrong");
  assert.equal(new Set(kept.slice(-9).map(day)).size, 7);
  assert.equal(new Set(kept.map((x) => x.slice(6, 12))).size, 12);
  assert.ok(kept.length >= 20 && kept.length <= 25, String(kept.length));
  // Day after day, the same rule never leaves less than it promises.
  let folder = [];
  for (const x of all.filter((_, i) => i % 2)) {
    folder.push(x);
    const old = new Set(tooMany(folder));
    folder = folder.filter((y) => !old.has(y));
  }
  assert.equal(new Set(folder.map((x) => x.slice(6, 12))).size, 12);
  assert.deepEqual(tooMany(["aeris-20260101T020000Z.backup"]), []);
});

/** Plays a running AERIS with two small databases and some photos. */
function standIn(key) {
  const loaded = {};
  const into = (name) => {
    loaded[name] = "";
    return { write: (bytes) => void (loaded[name] += bytes), end: async () => {} };
  };
  return {
    loaded,
    asked: [],
    own: { demo: false, secret: () => key, forBackup: () => ({ secrets: { "sign-in-admin": "word" }, people: [], checkpoints: "" }) },
    snapshot: async () => ({ id: "0-1", records: { drone: 12, evidence: 96 }, end() {} }),
    async *dump(database, snapshot) {
      yield Buffer.from(`copy of ${database} at ${snapshot ?? "now"}`);
    },
    load: (database) => into(database),
    hasFiles: () => true,
    async *files() {
      yield Buffer.from("photos");
    },
    loadFiles: () => into("files"),
    sql(text) {
      this.asked.push(text);
    },
  };
}

test("A backup holds both databases and the files, and a new AERIS gets them back", async () => {
  const key = newKey();
  const [old, fresh, folder] = [standIn(key), standIn(key), path.join(place, "all")];
  const made = await backup(old, folder);
  assert.deepEqual(fs.readdirSync(folder).length, 2, "the file and its checksum, and no half file");
  assert.match(old.asked[0], /'backup'.*aeris-\d{8}T\d{6}Z\.backup/s);
  const { about, secrets } = await open(made.file, key);
  assert.deepEqual(about.records, { drone: 12, evidence: 96 });
  assert.equal(secrets.secrets["sign-in-admin"], "word");
  await fill(fresh, made.file, key);
  const databases = { aeris: "copy of aeris at 0-1", aeris_sign_in: "copy of aeris_sign_in at now" };
  assert.deepEqual(fresh.loaded, { ...databases, files: "photos" });
  // An old version keeps no files, and its backup still works.
  const [older, later] = [{ ...standIn(key), hasFiles: () => false }, standIn(key)];
  await fill(later, (await backup(older, folder)).file, key);
  assert.deepEqual(later.loaded, databases);
});

test("When a copy breaks off, no file is left that looks like a backup", async () => {
  const old = standIn(newKey());
  old.dump = async function* () {
    yield Buffer.from("half");
    throw new Error("The database could not be copied");
  };
  const folder = path.join(place, "broken");
  await assert.rejects(backup(old, folder), /could not be copied/);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test("Differences between a copy and the original are named", () => {
  assert.deepEqual(compare({ drone: 12, evidence: 96 }, { drone: 12, evidence: 96 }), []);
  assert.deepEqual(compare({ drone: 12, evidence: 96 }, { drone: 11, fleet: 3 }), [
    "drone: 12 records in the original, 11 in the copy",
    "evidence: 96 records in the original, no in the copy",
    "fleet: no records in the original, 3 in the copy",
  ]);
});
