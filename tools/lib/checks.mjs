// Every automatic check of AERIS. Used by "aeris check" and by GitHub.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fillDatabase, hasMigrations, startDatabase, updateDatabase } from "./database.mjs";
import { findSecrets, savedFiles } from "./secrets.mjs";
import { clock, run, runLogged, why, windows } from "./shell.mjs";
import { leavesBehind, migrationProblems, releases } from "./versions.mjs";

const website = "website";
const backend = "backend";

/** Which groups of checks a set of changed files needs. */
export function groupsFor(files) {
  const groups = new Set(["safety"]);
  for (const file of files) {
    if (file.startsWith(website)) groups.add("website");
    if (file.startsWith(backend)) groups.add("backend");
    if (/^(?:tools|docs|deploy|\.github)\//.test(file)) groups.add("tools");
  }
  return [...groups];
}
export const allGroups = ["safety", "tools", "website", "backend"];

/** The tests speak in one form, whatever the version of Node. `why` looks in it for the one that failed. */
export const oneForm = { NODE_OPTIONS: "--test-reporter=tap" };

/**
 * Runs the checks and prints one line for each. Returns what failed, with the useful end of its log.
 * A step returns {code, text, note}. `soft` steps only warn, for example when a server cannot be reached.
 */
export async function runChecks(root, { database = null, ...options } = {}) {
  const turn = takeTurn(root);
  if (turn.busy) return { passed: false, failed: [{ title: "Another check is running", text: turn.busy }], numbers: {} };
  // One throwaway database for all checks. It starts when the first check needs it.
  const shared = { db: database };
  try {
    return await allChecks(root, shared, options);
  } finally {
    if (!database && shared.db && !shared.db.problem) shared.db.stop();
    turn.over();
  }
}
/** Two checks at the same time would build into the same folders and spoil each other. */
export function takeTurn(root) {
  const note = path.join(root, ".aeris", "checking");
  const other = fs.existsSync(note) ? Number(fs.readFileSync(note, "utf8")) : 0;
  if (other && other !== process.pid && lives(other))
    return { busy: `The program with the number ${other} is checking this folder already. Wait until it is done. If there is no such program, delete ${note}` };
  fs.mkdirSync(path.dirname(note), { recursive: true });
  fs.writeFileSync(note, String(process.pid));
  return { over: () => fs.rmSync(note, { force: true }) };
}
function lives(number) {
  try {
    process.kill(number, 0); // asks only whether it is there
    return true;
  } catch (problem) {
    return problem.code === "EPERM";
  }
}
async function allChecks(root, shared, { groups = allGroups, say = console.log, stopEarly = false }) {
  const cache = path.join(root, ".aeris");
  fs.mkdirSync(path.join(cache, "logs"), { recursive: true });
  const env = {
    ...oneForm,
    npm_config_cache: path.join(cache, "npm"),
    npm_config_fund: "false",
    npm_config_update_notifier: "false",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  const long = (command, args, cwd, title, more = {}) =>
    runLogged(command, args, {
      cwd: path.join(root, cwd),
      env: { ...env, ...more.env },
      title,
      minutes: more.minutes ?? 30,
      log: path.join(cache, "logs", `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.log`),
    });
  const results = [];
  const numbers = {};
  const step = async (group, title, work) => {
    if (!groups.includes(group) || (stopEarly && results.some((r) => r.failed))) return true;
    const started = Date.now();
    let result;
    try {
      result = await work();
    } catch (error) {
      result = { code: 1, text: String(error.stack ?? error) };
    }
    const { soft } = result; // could not be checked, for example without internet: a warning, not a failure
    const failed = result.code !== 0;
    const state = !failed ? "ok    " : soft ? "note  " : "FAILED";
    say(`  ${state} ${title}${result.note ? ` (${result.note})` : ""}, ${clock(Date.now() - started)}`);
    results.push({ group, title, failed: failed && !soft, warned: failed && soft, text: why(result.text ?? ""), note: result.note });
    return !failed;
  };

  const needDatabase = (group, title) =>
    step(group, title, async () => {
      const db = (shared.db ??= await startDatabase(root, { onWait: (text) => say(`         ${text}`) }));
      return { code: db.problem ? 1 : 0, text: db.problem, note: db.name };
    });

  await step("safety", "No passwords or keys in the files", () => {
    const files = savedFiles(root);
    const found = findSecrets(root, files);
    return {
      code: found.length ? 1 : 0,
      note: `${files.length} files`,
      text: found.map((f) => `${f.file}:${f.line} ${f.what}`).join("\n"),
    };
  });
  await step("tools", "The command and the documents", async () => {
    const tests = fs.readdirSync(path.join(root, "tools/test")).filter((name) => name.endsWith(".test.mjs"));
    const r = await long("node", ["--test", ...tests.map((name) => `tools/test/${name}`)], ".", "Tool tests");
    return { ...r, note: count(r.text, /^(?:#|ℹ) pass (\d+)/m, "tests") };
  });

  if (groups.includes("website")) {
    const ready = await step("website", "Website: packages installed", () => installPackages(root, long));
    if (ready) {
      const script = (name, title, note, prepare) =>
        step("website", `Website: ${title}`, async () => {
          const more = await prepare?.();
          if (more?.problem) return { code: 1, text: more.problem };
          const r = await long(npm, ["run", name], website, `Website ${name}`, more);
          return note ? note(r) : r;
        });
      await script("format:check", "formatting");
      await script("typecheck", "types");
      await script("api:check", "its types of the API are up to date");
      await script("lint", "code rules");
      const real = hasMigrations(root); // the tests of sessions use a real database
      if (real) await needDatabase("website", "Website: throwaway database");
      await script(
        "test",
        "tests",
        (r) => {
          const number = (what) => Number(r.text.match(new RegExp(`^(?:#|ℹ) ${what} (\\d+)`, "m"))?.[1] ?? 0);
          numbers.website = number("pass");
          const skipped = number("skipped");
          // A run without a single test is a mistake, not a success. A skipped one was not checked.
          return { ...r, code: r.code || (numbers.website && !skipped ? 0 : 1), note: `${numbers.website} passed${skipped ? `, ${skipped} skipped` : ""}` };
        },
        async () => {
          if (!real) return;
          const problem = shared.db.problem ?? (await fillDatabase(root, shared.db, "aeris_web_test"));
          return problem ? { problem } : { env: shared.db.website("aeris_web_test") };
        },
      );
      // A warning that nobody reads helps nobody (mistake 43).
      await script("build", "build without a warning", (r) => ({ ...r, code: r.code || (/build encountered \d+ warning/.test(r.text) ? 1 : 0) }));
      await step("website", "Website: no known weak packages", async () => {
        const r = await long(npm, ["audit", "--audit-level=high"], website, "Website audit");
        if (r.code && !/vulnerabilit/i.test(r.text)) return { code: 1, soft: true, note: "could not ask the package server, so this was not checked", text: r.text };
        return r;
      });
      await step("website", "Website: list of components", () =>
        writeReport(root, "website-components.cdx.json", () =>
          run(npm, ["sbom", "--sbom-format", "cyclonedx", "--omit", "dev"], { cwd: path.join(root, website), env }),
        ),
      );
    }
  }

  if (groups.includes("backend")) {
    const java = findJava();
    const mvn = (args, title, more = {}) =>
      long(mvnw[0], [...mvnw.slice(1), "-B", "-ntp", localRepository, ...args], backend, title, { ...more, env: { ...java.env, ...more.env } });
    const ready = await step("backend", "Backend: Java 21", () => ({
      code: java.home ? 0 : 1,
      note: java.version,
      text: "Java 21 was not found. On Windows, type: winget install EclipseAdoptium.Temurin.21.JDK",
    }));
    if (ready) {
      await step("backend", "Backend: formatting", () => mvn(["spotless:check"], "Backend formatting"));
      await step("backend", "Database: the last release can still work with it", () => {
        const [last] = releases(root);
        const wrong = migrationProblems(root, last);
        return { code: wrong.length ? 1 : 0, note: !last ? "there is no release yet" : leavesBehind(root, last) ? `${last} is left behind on purpose` : last, text: wrong.join("\n") };
      });
      const have = await needDatabase("backend", "Backend: throwaway database");
      if (have) {
        const { db } = shared;
        await step("backend", "Backend: tests", async () => {
          await db.fresh("aeris_test");
          // Old results and old copies of migrations from another branch would spoil the run.
          for (const old of ["surefire-reports", "classes", "test-classes"])
            fs.rmSync(path.join(root, backend, "target", old), { recursive: true, force: true, maxRetries: 5 });
          const r = await mvn(["test", `-DargLine=${db.javaOption}`], "Backend tests", { env: db.environment("aeris_test") });
          const counted = countJavaTests(path.join(root, backend, "target/surefire-reports"));
          numbers.backend = counted.passed;
          return {
            code: r.code || (counted.passed === 0 ? 1 : 0),
            note: `${counted.passed} passed${counted.bad ? `, ${counted.bad} failed` : ""}${counted.skipped ? `, ${counted.skipped} skipped` : ""}`,
            text: r.code ? r.text.split("\n").filter((l) => /^\[ERROR\]/.test(l)).join("\n") || r.text : r.text,
          };
        });
        if (fs.existsSync(path.join(root, backend, "src/test/db/rules.sql"))) {
          await step("backend", "Database: nobody can break the rules", () => databaseRules(root, db));
        }
        const [last] = releases(root);
        if (last)
          await step("backend", "Database: an update leaves every old record whole", async () => {
            const { problem, records } = await updateDatabase(root, db, "aeris_update", `v${last}`);
            // An empty history is always whole, so it would prove nothing.
            const enough = records > 500;
            return {
              code: problem || !enough ? 1 : 0,
              note: problem ? undefined : `${records} records of ${last}`,
              text: problem ?? `Only ${records} records were there to look at.`,
            };
          });
      }
      await step("backend", "Backend: list of components", () => mvn(["org.cyclonedx:cyclonedx-maven-plugin:2.9.1:makeBom", "-DoutputDirectory=../.aeris/reports", "-DoutputName=backend-components.cdx", "-DoutputFormat=json"], "Backend components"));
      await step("backend", "Backend: no known weak packages", () => askOsv(root));
    }
  }
  const failed = results.filter((r) => r.failed);
  const report = {
    at: new Date().toISOString(), commit: run("git", ["rev-parse", "HEAD"], { cwd: root }).out.trim(),
    groups,
    numbers,
    passed: !failed.length,
    steps: results.map(({ text, ...rest }) => rest),
  };
  fs.mkdirSync(path.join(cache, "reports"), { recursive: true });
  fs.writeFileSync(path.join(cache, "reports", "last-check.json"), JSON.stringify(report, null, 2));
  return { passed: !failed.length, failed, results, numbers };
}

/** Maven keeps its downloads inside the AERIS folder, next to everything else that can be made again. */
export const localRepository = "-Dmaven.repo.local=../.aeris/m2";
const npm = windows ? "npm.cmd" : "npm";
const mvnw = windows ? [".\\mvnw.cmd"] : ["sh", "./mvnw"];

function count(text, pattern, what) {
  const n = text.match(pattern)?.[1];
  return n ? `${n} ${what}` : undefined;
}

/** `long` runs a command in a folder of AERIS. Nothing happens when the packages are there already. */
export async function installPackages(root, long) {
  const folder = path.join(root, website);
  const lock = createHash("sha256").update(fs.readFileSync(path.join(folder, "package-lock.json"))).digest("hex");
  const mark = path.join(folder, "node_modules", ".aeris-lock");
  if (fs.existsSync(mark) && fs.readFileSync(mark, "utf8") === lock) return { code: 0, note: "already there" };
  const r = await long(npm, ["ci"], website, "Website packages");
  if (r.code === 0) {
    fs.mkdirSync(path.dirname(mark), { recursive: true });
    fs.writeFileSync(mark, lock);
  }
  return r;
}

export function findJava() {
  const suffix = windows ? "java.exe" : "java";
  const homes = [process.env.JAVA_HOME];
  for (const base of windows
    ? ["C:\\Program Files\\Eclipse Adoptium", "C:\\Program Files\\Java", "C:\\Program Files\\Microsoft", "C:\\Program Files\\Amazon Corretto", "C:\\Program Files\\Zulu", path.join(process.env.USERPROFILE ?? "", ".jdks")]
    : ["/usr/lib/jvm"]) {
    if (fs.existsSync(base)) for (const name of fs.readdirSync(base)) if (/21/.test(name)) homes.push(path.join(base, name));
  }
  const onPath = run(windows ? "where.exe" : "which", ["java"]).out.split(/\r?\n/)[0];
  if (onPath) homes.push(path.dirname(path.dirname(fs.existsSync(onPath) ? fs.realpathSync(onPath) : onPath)));
  for (const home of homes) {
    if (!home || !fs.existsSync(path.join(home, "bin", windows ? "javac.exe" : "javac"))) continue;
    const text = run(path.join(home, "bin", suffix), ["-version"]);
    const version = (text.err + text.out).match(/version "(21[^"]*)"/)?.[1];
    if (version) return { home, version, env: { JAVA_HOME: home } };
  }
  return { home: null, env: {} };
}

export function countJavaTests(folder) {
  const total = { passed: 0, bad: 0, skipped: 0 };
  if (!fs.existsSync(folder)) return total;
  for (const name of fs.readdirSync(folder)) {
    if (!/^TEST-.*\.xml$/.test(name)) continue;
    const head = fs.readFileSync(path.join(folder, name), "utf8").match(/<testsuite [^>]*>/)?.[0] ?? "";
    const n = (key) => Number(head.match(new RegExp(`\\b${key}="(\\d+)"`))?.[1] ?? 0);
    const bad = n("failures") + n("errors");
    total.bad += bad;
    total.skipped += n("skipped");
    total.passed += n("tests") - bad - n("skipped");
  }
  return total;
}

/** Loads all migrations into an empty database and lets rules.sql try to break them. */
async function databaseRules(root, db) {
  const wrong = await fillDatabase(root, db, "aeris_rules");
  if (wrong) return { code: 1, text: wrong };
  const r = db.sql("aeris_rules", fs.readFileSync(path.join(root, backend, "src/test/db/rules.sql"), "utf8"));
  return { code: r.code, note: r.out.match(/ALL (\d+) CHECKS PASSED/)?.[0].toLowerCase(), text: `${r.out}\n${r.err}` };
}

function writeReport(root, name, work) {
  const r = work();
  if (r.code) return { code: 1, text: r.err || r.out };
  fs.mkdirSync(path.join(root, ".aeris/reports"), { recursive: true });
  fs.writeFileSync(path.join(root, ".aeris/reports", name), r.out);
  return { code: 0 };
}

/** Asks osv.dev, the open list of known weaknesses, about every Java package that AERIS ships. */
async function askOsv(root) {
  const file = path.join(root, ".aeris/reports/backend-components.cdx.json");
  if (!fs.existsSync(file)) return { code: 1, note: "no list of components" };
  const parts = JSON.parse(fs.readFileSync(file, "utf8")).components.filter((c) => c.group && c.version && c.scope !== "excluded");
  const server = process.env.AERIS_OSV_SERVER ?? "https://api.osv.dev";
  const ask = async (address, body) => {
    const answer = await fetch(server + address, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(30_000) });
    if (!answer.ok) throw new Error(`osv.dev answered ${answer.status}`);
    return answer.json();
  };
  let answers;
  try {
    answers = await ask("/v1/querybatch", { queries: parts.map((c) => ({ package: { ecosystem: "Maven", name: `${c.group}:${c.name}` }, version: c.version })) });
  } catch (error) {
    return { code: 1, soft: true, note: "could not reach osv.dev, so this was not checked", text: String(error) };
  }
  const found = [];
  for (const [i, result] of answers.results.entries()) {
    for (const { id } of result.vulns ?? []) {
      const detail = await ask(`/v1/vulns/${encodeURIComponent(id)}`);
      found.push({ id, part: `${parts[i].group}:${parts[i].name}:${parts[i].version}`, level: detail.database_specific?.severity ?? "UNKNOWN", what: detail.summary ?? "" });
    }
  }
  fs.writeFileSync(path.join(root, ".aeris/reports/backend-weaknesses.json"), JSON.stringify(found, null, 2));
  const bad = found.filter((f) => ["CRITICAL", "HIGH"].includes(f.level));
  return {
    code: bad.length ? 1 : 0,
    note: bad.length ? `${bad.length} serious: ${bad.map((b) => b.part).join(", ")}` : `${parts.length} packages, ${found.length} minor findings`,
    text: bad.map((b) => `${b.level} ${b.id} ${b.part} ${b.what}`).join("\n"),
  };
}
