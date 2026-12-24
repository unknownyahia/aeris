// Releases, going back, and the rule that a new database must fit the old program. With real Git, without Docker.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { missing } from "../lib/drill.mjs";
import { before, beforeLastMigration, closeChapter, filesOf, isNewKind, leavesBehind, migrationProblems, nameOf, newestFirst, news, releases, toStart } from "../lib/versions.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = "backend/src/main/resources/db/migration";

/** A small AERIS with one table, a program that uses it, and its first release. */
function world() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aeris versions-"));
  const put = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  };
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const save = (message, tag) => {
    git("add", "-A");
    git("-c", "user.name=T", "-c", "user.email=t@t.invalid", "commit", "-q", "--allow-empty", "-m", message);
    if (tag) git("tag", tag);
  };
  git("init", "-q", "-b", "main");
  put(".gitignore", ".aeris/\n");
  put(`${migrations}/V1__start.sql`, "CREATE TABLE battery (id uuid PRIMARY KEY, model text, colour text);\n");
  put("backend/src/main/java/Battery.java", 'class Battery { String sql = "SELECT id, model FROM battery"; }\n');
  put("CHANGELOG.md", "# What is new in AERIS\n\nThe newest version stands first.\n\n## 0.1.0, 1 March 2027\n\n- Batteries have a table.\n");
  save("Batteries", "v0.1.0");
  return { root, put, git, save, migrate: (sql, name = "V2__next.sql") => put(`${migrations}/${name}`, sql) };
}

test("A database change that hurts the last release is refused, with the reason", () => {
  for (const [sql, reason] of [
    ["ALTER TABLE battery DROP COLUMN model;", /V2__next\.sql removes battery\.model, and version 0\.1\.0 still uses it \(Battery\.java\)/],
    ["ALTER TABLE battery ADD COLUMN size int, DROP COLUMN IF EXISTS model;", /removes battery\.model/],
    ["DROP TABLE battery;", /removes the table battery/],
    ["ALTER TABLE battery RENAME TO pack;", /gives the table battery another name/],
    ['ALTER TABLE public.battery RENAME COLUMN "model" TO type;', /model another name/],
    ["ALTER TABLE battery ALTER COLUMN model TYPE varchar(20);", /changes the kind of battery\.model/],
    ["ALTER TABLE battery ALTER model SET NOT NULL;", /demands a value in battery\.model/],
    ["ALTER TABLE battery ADD COLUMN size int NOT NULL;", /adds battery\.size without a value/],
  ]) {
    const w = world();
    w.migrate(sql);
    w.save("change");
    const found = migrationProblems(w.root);
    assert.equal(found.length, 1, `${sql}\n${found.join("\n")}`);
    assert.match(found[0], reason);
  }
});

test("A version with a new first number may leave the old one behind, when a file says so", () => {
  const w = world();
  w.migrate("DROP TABLE battery;");
  w.save("change");
  assert.equal(leavesBehind(w.root), false);
  w.migrate("-- No way back to versions 1.x: another one.\nDROP TABLE battery;");
  assert.equal(leavesBehind(w.root), false, "that is not the version before");
  w.migrate("-- No way back to versions 0.x: nobody needs the table.\nDROP TABLE battery;");
  assert.equal(leavesBehind(w.root), true);
  assert.deepEqual(migrationProblems(w.root), []);
  assert.ok(isNewKind("1.0.0", "0.1.0") && !isNewKind("0.2.0", "0.1.0"));
});

test("A sealed table keeps its shape, because the seal covers the whole row", () => {
  const w = world();
  w.migrate("CREATE TABLE test (id uuid, value int);\nCREATE TRIGGER seal AFTER INSERT ON test FOR EACH ROW EXECUTE FUNCTION seal_record('id', 'id');\nCREATE TABLE seal_book (id uuid);");
  w.save("seals", "v0.2.0");
  w.migrate("ALTER TABLE test ADD COLUMN note text; ALTER TABLE seal_book ADD COLUMN note text; ALTER TABLE test ADD CONSTRAINT small CHECK (value < 9);", "V3__note.sql");
  assert.deepEqual(migrationProblems(w.root), ["V3__note.sql gives the sealed table test another shape, and then no seal of an old record fits any more. Put new facts into a table of their own."]);
});

test("A database change that only adds, or removes what nobody uses, is fine", () => {
  const w = world();
  w.migrate(`-- DROP TABLE battery; is only a comment
    ALTER TABLE battery ADD COLUMN size int, ADD COLUMN state text NOT NULL DEFAULT 'NEW';
    ALTER TABLE battery DROP COLUMN colour;
    CREATE TABLE label (id uuid PRIMARY KEY, battery_id uuid NOT NULL REFERENCES battery);`);
  w.save("change");
  assert.deepEqual(migrationProblems(w.root), []);
});

test("A migration of a release is never changed or removed", () => {
  const w = world();
  w.migrate("CREATE TABLE battery (id uuid PRIMARY KEY);", "V1__start.sql");
  assert.match(migrationProblems(w.root)[0], /V1__start\.sql was part of version 0\.1\.0 and is changed now/);
  fs.rmSync(path.join(w.root, migrations, "V1__start.sql"));
  assert.match(migrationProblems(w.root)[0], /is gone now/);
});

test("A file that runs again and again is never new, because an older program would not start any more", () => {
  const w = world();
  w.migrate("SELECT 1;", "R__models.sql");
  // Git does not even know the file yet, and it is found.
  assert.deepEqual(migrationProblems(w.root), ["R__models.sql is new, and version 0.1.0 would not start any more after it. Write it as a V file with the next number."]);
  w.save("models", "v0.2.0");
  assert.deepEqual(migrationProblems(w.root), []);
  w.migrate("SELECT 2;", "R__models.sql");
  assert.deepEqual(migrationProblems(w.root), []);
  fs.rmSync(path.join(w.root, migrations, "R__models.sql"));
  assert.match(migrationProblems(w.root)[0], /R__models\.sql was part of version 0\.2\.0 and is gone now/);
});

test("Real data runs on releases, sample data on the folder, and going back stays until somebody says otherwise", () => {
  const w = world();
  for (const tag of ["v0.9.0", "v0.10.0", "v1.0.0-beta", "v0.2.0"]) w.save("more", tag);
  assert.deepEqual(releases(w.root), ["0.10.0", "0.9.0", "0.2.0", "0.1.0"]);
  assert.ok(newestFirst("0.10.0", "0.9.9") < 0);
  assert.equal(toStart(w.root, { demo: true }), "folder");
  assert.equal(toStart(w.root, { demo: false }), "0.10.0");
  assert.equal(toStart(w.root, { demo: false, stay: "0.9.0" }), "0.9.0");
  assert.equal(toStart(w.root, { demo: false, stay: "0.9.0", fresh: true }), "0.10.0");
  assert.deepEqual([before(w.root, "0.10.0"), before(w.root, "0.1.0"), before(w.root, "folder")], ["0.9.0", undefined, "0.10.0"]);
  assert.equal(before(w.root, "0.10.0", ["0.2.0", "0.1.0"]), "0.2.0", "0.9.0 never ran here, so nobody knows whether it works");
  const now = nameOf(w.root, "folder");
  w.save("one more");
  assert.notEqual(nameOf(w.root, "folder"), now, "another state of the folder is another version");
});

test("An old version lies in its own folder, exactly as it was", () => {
  const w = world();
  w.put("backend/src/main/java/Battery.java", "class Battery { }\n");
  w.migrate("CREATE TABLE label (id uuid PRIMARY KEY);");
  w.save("later");
  const old = filesOf(w.root, "0.1.0");
  assert.match(fs.readFileSync(path.join(old, "backend/src/main/java/Battery.java"), "utf8"), /SELECT id, model/);
  assert.equal(filesOf(w.root, "0.1.0"), old);
  assert.equal(w.git("status", "--porcelain"), "", "our own folder did not change");
  assert.equal(filesOf(w.root, "folder"), w.root);
  assert.equal(beforeLastMigration(w.root), w.git("rev-parse", "--short=10", "v0.1.0"));
});

test("An old version comes back when Git has forgotten its folder", () => {
  const w = world();
  const old = filesOf(w.root, "0.1.0");
  fs.writeFileSync(path.join(old, "left-behind.txt"), "from an earlier try");
  fs.rmSync(path.join(w.root, ".git/worktrees"), { recursive: true });
  assert.equal(filesOf(w.root, "0.1.0"), old);
  assert.equal(w.git("-C", old, "status", "--porcelain"), "", "it is exactly that version again");
});

/** What somebody writes under "Next" before a release. */
const written = (w, lines) => w.put("CHANGELOG.md", fs.readFileSync(path.join(w.root, "CHANGELOG.md"), "utf8").replace("## 0.1.0", `## Next\n\n${lines}\n\n## 0.1.0`));

test("The lines under Next become the chapter of the release", () => {
  const w = world();
  assert.equal(news(w.root), "");
  written(w, "- Every battery has tests.\n- They stay forever.");
  assert.equal(news(w.root), "- Every battery has tests.\n- They stay forever.");
  closeChapter(w.root, "0.2.0", "5 March 2027");
  assert.equal(news(w.root), "", "the next release begins empty");
  const text = fs.readFileSync(path.join(w.root, "CHANGELOG.md"), "utf8");
  assert.equal(text, "# What is new in AERIS\n\nThe newest version stands first.\n\n## 0.2.0, 5 March 2027\n\n- Every battery has tests.\n- They stay forever.\n\n## 0.1.0, 1 March 2027\n\n- Batteries have a table.\n");
});

test("The drill finds a missing record", () => {
  const all = new Set(["fleet 1", "evidence 7", "evidence 8"]);
  assert.deepEqual(missing(all, new Set(["fleet 1", "evidence 7", "evidence 8", "evidence 9"])), []);
  assert.deepEqual(missing(all, new Set(["fleet 1", "evidence 8"])), ["evidence 7"]);
});

test("aeris release says what is missing before it begins", () => {
  const w = world();
  const aeris = (...args) => {
    const r = spawnSync(process.execPath, [path.join(here, "..", "aeris.mjs"), ...args], { encoding: "utf8", env: { ...process.env, AERIS_ROOT: w.root, AERIS_PRIVATE_FOLDER: path.join(w.root, ".aeris/private"), NODE_TEST_CONTEXT: undefined } });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  assert.match(aeris("release", "2").out, /three numbers, for example 1\.2\.0/);
  assert.match(aeris("release", "0.1.0").out, /0\.1\.0 is not newer than 0\.1\.0/);
  assert.match(aeris("release", "0.2.0").out, /says nothing under "Next"/);
  written(w, "- Every battery has tests.");
  assert.match(aeris("release").out, /The newest release is 0\.1\.0\. Since then:[\s\S]*Every battery has tests[\s\S]*release 0\.2\.0/);
  assert.match(aeris("release", "0.2.0").out, /There are changes that are not in Git yet/);
  w.migrate("-- No way back to versions 0.x: nobody needs the table.\nDROP TABLE battery;");
  w.save("Without the table");
  const r = aeris("release", "0.2.0");
  assert.equal(r.code, 1);
  assert.match(r.out, /leaves 0\.1\.0 behind[\s\S]*1\.0\.0/);
  assert.equal(w.git("tag"), "v0.1.0");
});
