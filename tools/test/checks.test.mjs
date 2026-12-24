// The checks themselves are checked: which of them run, what the scanner finds, and that no tool touches other programs.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { countJavaTests, groupsFor, oneForm } from "../lib/checks.mjs";
import { findSecrets } from "../lib/secrets.mjs";
import { run, why } from "../lib/shell.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("no page and no tool clears the containers or the data of other programs on this computer", () => {
  const { out } = run("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*.md", "*.mjs", "*.ps1", "*.cmd", "*.sh", "*.yaml", "*.yml", "*.json"], { cwd: root });
  const files = out.split("\n").filter((file) => file && fs.existsSync(path.join(root, file)));
  assert.ok(files.length > 100);
  const clears = /docker\W+(?:system|container|volume|network)\W+prune/;
  for (const way of ["docker system prune", 'docker(["volume", "prune"])', 'run("docker", ["container", "prune", "-f"])']) assert.match(way, clears);
  assert.deepEqual(files.filter((file) => clears.test(fs.readFileSync(path.join(root, file), "utf8"))).filter((file) => file !== "tools/test/checks.test.mjs"), []);
});

test("on every computer, the tests get a database of their own that asks for a password", () => {
  const code = fs.readFileSync(path.join(root, "tools/lib/database.mjs"), "utf8");
  assert.match(code, /POSTGRES_PASSWORD=\$\{password\}/, "in Docker");
  assert.match(code, /"-A", "scram-sha-256"/, "with an installed PostgreSQL");
  // Only where the programs are may come from outside, never a server that is running already.
  assert.deepEqual([...code.matchAll(/process\.env\.(AERIS_\w+)/g)].map(([, name]) => name), ["AERIS_POSTGRES_BIN"]);
});

test("the database of the tests has its users before any part of the checks needs them", () => {
  const code = fs.readFileSync(path.join(root, "tools/lib/database.mjs"), "utf8");
  const [, start, rest] = code.split(/^export async function (?=startDatabase|fillDatabase)/m);
  assert.match(start, /sql\("postgres", fs\.readFileSync\(path\.join\(root, "backend\/db\/roles\.sql"\)/);
  assert.doesNotMatch(rest.split(/^export /m)[0], /roles\.sql/, "no single part brings them along, because then the others would lean on it");
});

test("on GitHub, each build in Docker finds the jars of the last run in the place where it looks for them", () => {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const [, place] = read("deploy/backend/Dockerfile").match(/--mount=type=cache,id=([\w-]+),target=\/root\/\.m2 /);
  const workflow = read(".github/workflows/checks.yml");
  assert.match(workflow, new RegExp(`--mount=type=cache,id=${place},target=/m2 mkdir -p /m2/repository && cp`), "it gets them");
  const builds = workflow.split(/^  (?=\w+:$)/m).filter((job) => /\.\/aeris (?:start|rollback)/.test(job));
  assert.equal(builds.length, 3);
  for (const job of builds) assert.match(job, /[&*]jars-again\n[\s\S]*[&*]jars-for-docker\n[\s\S]*\.\/aeris /, job.slice(0, 20));
});

test("whoever has just cloned AERIS can type ./aeris start, and GitHub starts it in the same way", () => {
  const { out } = run("git", ["ls-files", "--stage", "aeris", "backend/mvnw"], { cwd: root });
  assert.deepEqual(out.trim().split("\n").map((line) => `${line.slice(0, 6)} ${line.split("\t")[1]}`), ["100755 aeris", "100755 backend/mvnw"], "Linux and Mac run a file only when Git says that it is a program");
  const folder = path.join(root, ".github/workflows");
  const jobs = fs.readdirSync(folder).flatMap((file) => fs.readFileSync(path.join(folder, file), "utf8").split("\njobs:\n")[1].split(/^  (?=\w+:$)/m).slice(1));
  assert.ok(jobs.length > 5);
  for (const job of jobs) {
    assert.match(job, /run: \.\/aeris /, job.slice(0, 20));
    assert.doesNotMatch(job, /node tools/, "no way that no person takes");
  }
});

test("the sign on the front page turns red only when AERIS fails, and not when GitHub has no computer free", () => {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const [, workflow] = read("README.md").match(/actions\/workflows\/([\w.]+)\/badge\.svg/);
  const computers = [...read(`.github/workflows/${workflow}`).matchAll(/runs-on: (\S+)/g)].map(([, name]) => name);
  assert.ok(computers.length > 3);
  for (const name of computers) assert.match(name, /^(?:ubuntu|windows)-[\d.]+$/, "Macs are scarce at GitHub (mac.yml)");
});

test("a check that failed shows the test that failed, wherever it stands in the log", () => {
  const one = (n, name) => `ok ${n} - ${name}\n  ---\n  duration_ms: 1\n  ...`;
  const log = [one(1, "good"), `not ${one(2, "the wheel is round")}`, ...Array.from({ length: 90 }, (_, i) => one(i + 3, "good"))].join("\n");
  assert.equal(why(log), `not ${one(2, "the wheel is round")}`);
  assert.equal(why("first\nlast\n", 1), "last");
});

test("a check that failed shows the test that failed, whatever the version of Node", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "aeris-why-"));
  try {
    const good = Array.from({ length: 90 }, (_, i) => `test("good ${i}", () => {});`).join("\n");
    fs.writeFileSync(path.join(folder, "wheel.test.mjs"), `import { test } from "node:test";\n${good}\ntest("the wheel is round", () => { throw new Error("It is square"); });\n`);
    // Node does not run tests inside of tests, unless it does not know about it.
    const { code, out } = run(process.execPath, ["--test", "wheel.test.mjs"], { cwd: folder, env: { ...oneForm, NODE_TEST_CONTEXT: undefined } });
    assert.equal(code, 1);
    assert.match(why(out), /^ *not ok 91 - the wheel is round\n[\s\S]*It is square/m);
    assert.doesNotMatch(why(out), /good/);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("the scanner finds keys and ignores placeholders", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "aeris-scan-"));
  const cases = {
    "a.txt": ["-----BEGIN " + "PRIVATE KEY-----", 1],
    "b.txt": ['clientSecret: "' + "q9".repeat(9) + '"', 1],
    "c.txt": ["postgres://user:" + "hunter2x@db/x", 1],
    "d.txt": ['password: "${DB_PASSWORD}"\npassword = "<your password here>"\npassword="$POSTGRES_PASSWORD"', 0],
    ".env": ["A=1", 1],
    ".env.example": ["A=", 0],
  };
  for (const [name, [text]] of Object.entries(cases)) fs.writeFileSync(path.join(folder, name), text);
  for (const [name, [, expected]] of Object.entries(cases)) assert.equal(findSecrets(folder, [name]).length, expected, name);
});

test("only the checks that matter run", () => {
  assert.deepEqual(groupsFor(["README.md"]), ["safety"]);
  assert.deepEqual(groupsFor(["docs/a.md"]), ["safety", "tools"]);
  assert.deepEqual(groupsFor(["backend/pom.xml", "website/a.mjs"]).sort(), ["backend", "safety", "website"]);
});

test("Java results are counted from the reports", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "aeris-java-"));
  fs.writeFileSync(path.join(folder, "TEST-a.xml"), '<?xml version="1.0"?>\n<testsuite name="a" tests="10" errors="1" skipped="2" failures="1">');
  assert.deepEqual(countJavaTests(folder), { passed: 6, bad: 2, skipped: 2 });
});
