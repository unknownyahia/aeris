import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readCheckpoints, spans, verifyHistory } from "../lib/history.mjs";

const mark = (letter) => letter.repeat(64);
const line = (day, letter) => JSON.stringify({ checkpoint: 1, takenAt: `2027-03-${day}T02:00:01.123456Z`, histories: 9, records: 99, fingerprint: mark(letter) });
const place = fs.mkdtempSync(path.join(os.tmpdir(), "aeris-history-"));
test.after(() => fs.rmSync(place, { recursive: true, force: true }));

/** A database that knows these fingerprints. */
const database = (fingerprints, broken = []) => {
  const asked = [];
  return {
    asked,
    sql(question) {
      asked.push(question);
      if (question.includes("history_fingerprint_at")) return { code: 0, err: "", out: [...question.matchAll(/\((\d+), timestamptz/g)].map(([, n]) => `${n} ${mark(fingerprints[n - 1])}`).join("\n") };
      return { code: 0, err: "", out: question.includes("check_history") ? broken.join("\n") : "115\n" };
    },
  };
};
function verify(text, db) {
  const file = path.join(place, "checkpoints.jsonl");
  fs.writeFileSync(file, text);
  const said = [];
  return { code: verifyHistory({ sql: db.sql, file, say: (words) => said.push(words) }), text: said.join("\n") };
}

test("When every checkpoint fits, the history is intact", () => {
  const { code, text } = verify([line("01", "a"), line("02", "b"), line("03", "c")].join("\n") + "\n", database("abc"));
  assert.equal(code, 0);
  assert.match(text, /All checkpoints from 1 March 2027 to 3 March 2027 fit/);
  assert.match(text, /115 histories checked/);
  assert.match(text, /The history is intact\.$/);
});

test("A change is narrowed down to the nights between which it happened", () => {
  const { code, text } = verify(["01", "02", "03", "04", "05"].map((d, i) => line(d, "abcde"[i])).join("\n"), database("axxde"));
  assert.equal(code, 1);
  assert.match(text, /The checkpoints from 2 March 2027 to 3 March 2027 do not fit/);
  assert.match(text, /saved before 2 March 2027 was changed between 3 March 2027 and 4 March 2027/);
  assert.match(verify([line("01", "a"), line("02", "b")].join("\n"), database("ax")).text, /The checkpoint from 2 March 2027 does not fit.*\n.*was changed after 2 March 2027/);
});

test("A record that does not fit its seal is named", () => {
  const { code, text } = verify(line("01", "a"), database("a", ["1234, record 12 (evidence): the record was changed"]));
  assert.equal(code, 1);
  assert.match(text, /record 12 \(evidence\): the record was changed/);
});

test("A damaged line is a finding, and nothing from the file reaches the database unchecked", () => {
  const db = database("a");
  const evil = JSON.stringify({ takenAt: "2027-03-01T02:00:01Z'); DROP TABLE evidence; --", fingerprint: mark("a") });
  const { code, text } = verify([line("01", "a"), evil, "half a li"].join("\n"), db);
  assert.equal(code, 1);
  assert.match(text, /Line 2 of the file cannot be read/);
  assert.match(text, /Line 3 of the file cannot be read/);
  assert.ok(!db.asked.join().includes("DROP"));
  assert.deepEqual(readCheckpoints("\n\n"), []);
});

test("Without a file, the command says where it would be", () => {
  const said = [];
  assert.equal(verifyHistory({ sql: null, file: path.join(place, "nothing.jsonl"), say: (words) => said.push(words) }), 1);
  assert.match(said[0], /There is no file with checkpoints/);
});

test("Neighbours that do not fit become one span", () => {
  const lines = [true, false, false, true, false].map((fits, i) => ({ fits, i }));
  assert.deepEqual(spans(lines).map((s) => [s.first.i, s.last.i, s.next?.i]), [[1, 2, 3], [4, 4, undefined]]);
});
