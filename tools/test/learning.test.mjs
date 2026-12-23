// Mistakes and decisions stand in files that people read. These tests keep them whole: no mistake without its guard, no
// decision without its alternatives.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { takeTurn } from "../lib/checks.mjs";
import { git } from "../lib/git.mjs";
import { deadLinks, learningProblems, mistakesInNumbers, readDecisions, readMistakes, search, toLookAtAgain } from "../lib/learning.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("every mistake names its cause and what stops it, and every decision says why not the others", () => {
  assert.deepEqual(learningProblems(root), []);
  assert.ok(readMistakes(root).length > 15 && readDecisions(root).length > 20);
});

test("no link in any document leads nowhere", () => {
  const files = git(root, "ls-files", "--cached", "--others", "--exclude-standard", "*.md").split("\n").filter((file) => file && fs.existsSync(path.join(root, file)));
  assert.ok(files.length > 60, `only ${files.length} documents`);
  assert.deepEqual(deadLinks(root, files), []);
});

test("the front page counts the decisions and the mistakes right", () => {
  const [, decisions, mistakes] = fs.readFileSync(path.join(root, "README.md"), "utf8").match(/(\d+) decisions and (\d+) mistakes/);
  assert.deepEqual([Number(decisions), Number(mistakes)], [readDecisions(root).length, readMistakes(root).length]);
});

const mistake = (more = {}) => `## 1. Something broke
2026-12-23. Found ${more.found ?? "by a check"}. Behind it: ${more.kind ?? "only the good case"}. Areas: ${more.areas ?? "backend"}.${more.again ?? ""}

**What happened.** It broke.

**Why.** ${more.why ?? "Nobody had looked."}

**What we changed.** We looked.

**What stops it.** ${more.guard ?? "[`it works now`](../../some.test.mjs)"}

**What we learned.** Look first. Then build.
`;
const decision = (more = {}) => `---
status: ${more.status ?? "in force"}
date: 2026-12-22
written: 2026-12-23
areas: database
look-again: ${more.again ?? "when it gets slow"}
---
# 1. One database

**The question.** Where does it go?

**We chose:** PostgreSQL. It is there already.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A file | Simple | Two people cannot write at once |
${more.second ?? "| Two databases | Fast | Twice the work |"}

**What would change our mind.** A question that takes longer than a second.

**How we see whether it was right.** ${more.see ?? "[numbers](../../some.test.mjs)"}
`;
/** A small folder with one mistake and one decision. */
function folder(m = {}, d = {}) {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), "aeris-learning-"));
  test.after(() => fs.rmSync(at, { recursive: true, force: true }));
  for (const part of ["docs/learning", "docs/decisions"]) fs.mkdirSync(path.join(at, part), { recursive: true });
  fs.writeFileSync(path.join(at, "some.test.mjs"), 'test("it works now", () => {});');
  fs.writeFileSync(path.join(at, "docs/learning/mistakes.md"), `# Mistakes\n\n${mistake(m)}`);
  fs.writeFileSync(path.join(at, "docs/decisions/0001-one-database.md"), decision(d));
  return at;
}

test("whatever is missing is named", () => {
  assert.deepEqual(learningProblems(folder()), []);
  const says = (m, d) => learningProblems(folder(m, d)).join("\n");
  assert.match(says({ guard: "We will be careful." }), /Mistake 1 names nothing that stops it/);
  assert.match(says({ guard: "[`an old test`](../../some.test.mjs)" }), /names "an old test", and some\.test\.mjs has no such thing any more/);
  assert.match(says({ guard: "[x](../../gone.mjs)" }), /names \.\.\/\.\.\/gone\.mjs, which does not exist/);
  assert.match(says({ why: "" }), /does not say "Why\."/);
  assert.match(says({ found: "yesterday" }), /was found "yesterday"\. Choose from/);
  assert.match(says({ kind: "bad luck" }), /has "bad luck" behind it/);
  assert.match(says({ again: " The same as 1." }), /is the same as 1, which does not come before it/);
  assert.match(says({}, { second: "" }), /at least two other ways/);
  assert.match(says({}, { again: "some day" }), /has to say when to look at it again/);
  assert.match(says({}, { status: "replaced by 7" }), /is replaced by 7, which does not exist/);
  assert.match(says({}, { see: "[x](../../nothing.md)" }), /does not exist/);
});

test("a decision comes back when its day has come", () => {
  const due = (again, status) => toLookAtAgain(readDecisions(folder({}, { again, status })), "2026-12-23").length;
  assert.equal(due("on 2026-12-23"), 1);
  assert.equal(due("on 2027-01-01"), 0);
  assert.equal(due("on 2026-01-01", "replaced by 1"), 0);
  assert.equal(due("never"), 0);
  assert.equal(due("when somebody asks for it"), 0);
});

test("everything that was learned about something is found by its words", () => {
  const at = folder();
  assert.deepEqual(search(at, ["POSTGRESQL"]).decisions.map((d) => d.number), [1]);
  assert.deepEqual(search(at, ["1"]).decisions.map((d) => d.number), [1]);
  assert.deepEqual(search(at, ["looked"]).mistakes.map((m) => m.number), [1]);
  assert.deepEqual(search(at, ["looked", "nowhere"]), { decisions: [], mistakes: [] });
  const { found, kinds } = mistakesInNumbers(readMistakes(at));
  assert.deepEqual([found, kinds], [[["by a check", 1]], [["only the good case", 1]]]);
});

test("Only one check runs at a time", async () => {
  const at = folder();
  const mine = takeTurn(at);
  assert.ok(!mine.busy);
  mine.over();
  const other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"]);
  fs.writeFileSync(path.join(at, ".aeris/checking"), String(other.pid));
  assert.match(takeTurn(at).busy, new RegExp(`${other.pid} is checking this folder already`));
  other.kill();
  await new Promise((gone) => other.on("exit", gone));
  const again = takeTurn(at); // the other one broke off and left its note
  assert.ok(!again.busy);
  again.over();
  assert.ok(!fs.existsSync(path.join(at, ".aeris/checking")));
});
