// The arithmetic behind "aeris measure". The measuring itself needs Docker and runs before every version.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { fetchedFor, goals, gotWorse, keepNumbers, middle, page, reached, readNumbers } from "../lib/measure.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const entry = (numbers, computer = "2 x A") => ({ on: "2026-12-23", version: "0.1.2", computer, numbers });

test("the middle and the slow end of a list", () => {
  assert.equal(middle([5, 1, 3]), 3);
  assert.equal(middle([1]), 1);
  const hundred = Array.from({ length: 100 }, (_, i) => 100 - i);
  assert.equal(middle(hundred, 0.95), 95, "95 of 100 are not slower");
});

test("a goal can be a limit or a minimum", () => {
  assert.ok(reached({ most: 1000 }, 1000) && !reached({ most: 1000 }, 1001));
  assert.ok(reached({ least: 5 }, 5) && !reached({ least: 5 }, 4));
  for (const [name, goal] of Object.entries(goals)) assert.ok(goal.says && goal.unit && goal.how && (goal.most ?? goal.least) > 0, name);
});

test("a page weighs what a browser fetches for it, also what only the header names", () => {
  const [style, letters, program] = ["chunks/a.css", "media/archivo.p.1.woff2", "chunks/b.js"].map((file) => `/_next/static/${file}`);
  const text = `<link rel="stylesheet" href="${style}"><script src="${program}"></script><a href="/parts">Parts</a><script src="${program}"></script>`;
  const answer = (policy) => ({ text, headers: new Headers({ link: `<${letters}>; rel=preload; as="font", <${style}>; rel=preload; as="style"`, "content-security-policy": policy }) });
  assert.deepEqual(fetchedFor(answer("script-src 'self'")).sort(), [style, letters, program].sort());
  assert.deepEqual(fetchedFor(answer("script-src 'none'")).sort(), [style, letters].sort(), "a program that may not run is not fetched");
});

test("only a goal that the last version reached on the same computer holds up a new one", () => {
  const good = entry({ list: 300, rush: 9 });
  const bad = entry({ list: 1500, rush: 3 });
  assert.equal(gotWorse([good, bad], bad).length, 2);
  assert.match(gotWorse([good, bad], bad)[0], /Open the list of batteries: 1500 ms, before 300 ms, goal: 1000 ms/);
  assert.deepEqual(gotWorse([bad, bad], entry({ list: 1600 })), [], "it was missed before");
  assert.deepEqual(gotWorse([entry({ list: 300 }, "8 x B"), bad], bad), [], "another computer proves nothing");
  assert.deepEqual(gotWorse([bad], bad), [], "the first measuring");
  const slower = entry({ list: 900, rush: 6 });
  assert.deepEqual(gotWorse([good, slower], slower), [], "slower, but within the goal");
});

test("every measurement stays, and the page tells the whole truth", () => {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), "aeris-numbers-"));
  test.after(() => fs.rmSync(at, { recursive: true, force: true }));
  for (const folder of ["docs/learning", "docs/decisions"]) fs.cpSync(path.join(root, folder), path.join(at, folder), { recursive: true });
  fs.rmSync(path.join(at, "docs/learning/numbers.json"), { force: true });
  assert.deepEqual(readNumbers(at), []);
  keepNumbers(at, entry({ list: 300, home: 30000 }));
  keepNumbers(at, entry({ list: 280, home: 30001 }));
  assert.deepEqual(readNumbers(at).map((e) => e.numbers.list), [300, 280]);
  const text = fs.readFileSync(path.join(at, "docs/learning/numbers.md"), "utf8");
  assert.equal(text, page(at, readNumbers(at)));
  assert.match(text, /\| Open the list of batteries \| \*\*280\*\* ms \| 1000 ms \| yes \| 300 \|/);
  assert.match(text, /\| Open the work queue, the first page after signing in \| \*\*30001\*\* ms \| 1000 ms \| \*\*no\*\* \| 30000 \|/);
  assert.match(text, /not measured/, "what was not measured says so");
  assert.match(text, /The same battery tested twice agrees within 2 points/, "goals that nobody can measure yet are not hidden");
});
