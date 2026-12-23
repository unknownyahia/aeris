// Starts and stops the whole system on this computer. Touches only things that carry the mark of this AERIS.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { openPrivate, privateFolder, realm, word } from "./private.mjs";
import { atTheEnd, clock, run, runLogged, tail } from "./shell.mjs";
import { changeAdministrator, matchSettings } from "./sign-in-admin.mjs";

export const usualPorts = { website: 3206, signIn: 8380, backend: 8280, numbers: 8281 };
const what = { website: "the website", signIn: "the sign-in page", backend: "the backend", numbers: "the health check" };
// Tests put a stand-in here, for example for a computer without Docker.
const [program, ...first] = JSON.parse(process.env.AERIS_DOCKER ?? '["docker"]');
const docker = (args, options) => run(program, [...first, ...args], { timeout: 120_000, ...options });

/** What went wrong, from logs that are meant for programs: only warnings and errors, and the last cause of each. */
export function readable(logs) {
  const lines = logs.split("\n").filter(Boolean);
  const told = lines.map((line) => {
    try {
      const { level, message, stack_trace: stack = "", exception } = JSON.parse(line);
      const cause = [...stack.matchAll(/^Caused by: (.+)$/gm)].at(-1)?.[1] ?? exception?.message;
      return { bad: /WARN|ERROR|FATAL/.test(level), text: `${message}`.trim() + (cause ? `\n    because: ${cause}` : "") };
    } catch {
      return { bad: true, text: line };
    }
  });
  const bad = told.filter((line) => line.bad);
  return [...new Set((bad.length ? bad : told.slice(-5)).map((line) => line.text))].join("\n");
}

/** Returns nothing when Docker works, or a sentence that says what to do. */
export function dockerProblem() {
  const info = docker(["info", "--format", "{{.OSType}} {{.MemTotal}}"], { timeout: 30_000 });
  if (info.missing) return "AERIS needs Docker Desktop. Type:  winget install Docker.DockerDesktop  Then restart the computer and try again.";
  if (info.code) return "Docker Desktop is not running. Open it, wait until it says that the engine runs, and try again.";
  if (!info.out.startsWith("linux")) return 'Docker is set to Windows containers. Right-click the whale beside the clock, choose "Switch to Linux containers", and try again.';
  if (docker(["compose", "version"]).code) return "This Docker is too old. Update Docker Desktop and try again.";
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer().on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
const isFree = (port) =>
  new Promise((resolve) => {
    const server = net.createServer().on("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });

/**
 * One AERIS on this computer. `project` is its name; everything it makes begins with that name. `files` is the folder of
 * the version that runs (tools/lib/versions.mjs), and `version` the mark on its programs: "local" is this folder as it is.
 * `signIn` keeps a newer sign-in service when an older AERIS comes back: Keycloak never works on the database of a newer
 * Keycloak, and a newer one gives every older website what it needs.
 */
export function system(root, { project = "aeris", ports = usualPorts, demo = true, say = console.log, files = root, version = "local", signIn: service = version } = {}) {
  if (!/^aeris(-[a-z0-9]+)*$/.test(project)) throw new Error("Names begin with aeris");
  const folder = privateFolder(project);
  const website = `http://localhost:${ports.website}`;
  const signIn = `http://localhost:${ports.signIn}`;
  let own; // the private folder, once it is open

  const environment = () => ({
    AERIS_PROJECT: project,
    AERIS_VERSION: version,
    AERIS_OWNER: own.owner,
    AERIS_PRIVATE: folder.replaceAll("\\", "/"),
    AERIS_WEBSITE_ADDRESS: website,
    AERIS_SIGN_IN_ADDRESS: signIn,
    AERIS_WEBSITE_PORT: String(ports.website),
    AERIS_SIGN_IN_PORT: String(ports.signIn),
    AERIS_BACKEND_PORT: String(ports.backend),
    AERIS_NUMBERS_PORT: String(ports.numbers),
    // Nobody would miss the made-up records of the demo.
    AERIS_WANTS_BACKUP: String(!own.demo),
    AERIS_DEMO_DATA: own.demo ? ",classpath:db/demo" : "",
  });
  const newer = path.join(folder, "made", "newer-sign-in.yaml");
  const compose = (...args) => ["compose", "--file", path.join(files, "deploy", "compose.yaml"), ...(service === version ? [] : ["--file", newer]), "--project-name", project, ...args];
  const quick = (...args) => docker(compose(...args), { env: environment(), timeout: 300_000 });
  const long = (title, minutes, ...args) =>
    runLogged(program, [...first, ...compose(...args)], { env: environment(), title, minutes, log: path.join(root, ".aeris", "logs", `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.log`) });

  const containers = () =>
    docker(["ps", "--all", "--filter", `label=com.docker.compose.project=${project}`, "--format", "{{.ID}}"])
      .out.split("\n")
      .filter(Boolean);
  const inspect = (ids) => (ids.length ? JSON.parse(docker(["inspect", ...ids]).out) : []);
  /** Which of its volumes with data exist, as a word for "docker volume rm". */
  const volumes = () => ["database", "files"].map((v) => `${project}-${v}`).filter((name) => !docker(["volume", "inspect", name]).code).join(" ");
  const volumeOwner = () => {
    const seen = docker(["volume", "inspect", `${project}-database`, "--format", '{{index .Labels "aeris.owner"}}']);
    return seen.code ? null : seen.out.trim();
  };

  /** Something with our name but another mark is never touched. */
  function stranger() {
    const others = inspect(containers()).filter((c) => c.Config.Labels["aeris.owner"] !== own.owner);
    if (others.length) return `Docker already has something called ${others[0].Name.slice(1)} that this AERIS did not make. Nothing was changed.`;
    const owner = volumeOwner();
    if (owner !== null && owner !== own.owner)
      return [
        `The database of an earlier AERIS is still there (${project}-database), but its passwords are gone from ${folder}.`,
        "Put that folder back from a backup. To begin again with an empty AERIS instead, remove the old database yourself:",
        `  docker volume rm ${volumes()}`,
      ].join("\n");
  }

  async function busyPort() {
    const mine = new Set(inspect(containers()).filter((c) => c.State.Running).flatMap((c) => Object.values(c.HostConfig.PortBindings ?? {}).flat().map((b) => Number(b.HostPort))));
    for (const [name, port] of Object.entries(ports))
      if (!mine.has(port) && !(await isFree(port))) return `Port ${port} is already used by another program, and ${what[name]} of AERIS needs it. Close that program and try again.`;
  }

  /** A program inside the database container that is used while it runs, for example to copy a database. */
  const talkTo = (...args) => talk("exec", "-T", "database", ...args);
  /** A program beside the backend that sees its files, also while the backend itself does not run. */
  const besideFiles = (word, ...args) => ["run", "--rm", "--no-deps", "-T", "--entrypoint", word, "backend", ...args];
  function talk(...args) {
    const child = spawn(program, [...first, ...compose(...args)], { env: { ...process.env, ...environment() }, windowsHide: true });
    let said = "";
    child.stderr.on("data", (text) => (said = (said + text).slice(-4000)));
    child.stdin.on("error", () => {}); // the exit code says what went wrong
    const ended = new Promise((resolve) => child.on("close", resolve).on("error", () => resolve(1)));
    return { child, ended, why: () => clean(said.trim()) };
  }
  /** Takes in a copy piece by piece. */
  const filled = ({ child, ended, why }) => ({
    write: (bytes) => child.stdin.write(bytes) || Promise.race([once(child.stdin, "drain"), ended]),
    async end() {
      child.stdin.end();
      if (await ended) throw new Error(`The copy could not be loaded: ${why()}`);
    },
  });
  const psql = (database) => ["psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database];

  /** No password ever reaches the screen, whatever a program writes into its log. */
  const clean = (text) => own.everySecret().reduce((t, s) => t.replaceAll(s.value, "(hidden)"), text);

  const nameOf = (c) => c.Config.Labels["com.docker.compose.service"];
  const sick = () => inspect(containers()).filter((c) => !c.State.Running || (c.State.Health && c.State.Health.Status !== "healthy"));
  function whyNot() {
    return sick()
      .map((c) => {
        const logs = docker(["logs", "--tail", "300", c.Id]);
        return `${nameOf(c)}: ${c.State.Running ? c.State.Health?.Status : `stopped with code ${c.State.ExitCode}`}\n${clean(tail(readable(logs.out + logs.err), 15))}`;
      })
      .join("\n\n");
  }

  const self = {
    project,
    ports,
    version,
    website,
    signIn,
    folder,
    backend: `http://localhost:${ports.backend}`,
    get own() {
      return own;
    },
    containers: () => inspect(containers()),
    hasData: () => volumeOwner() !== null,
    volumes,
    logs: () => {
      const r = quick("logs", "--no-color");
      return r.out + r.err;
    },
    compose: quick,
    /** The file with one fingerprint of all histories per night. */
    checkpoints: path.join(folder, "checkpoints", "history-checkpoints.jsonl"),

    /** For commands that need a running AERIS. Returns nothing, or a sentence that says what to do. */
    open() {
      const missing = dockerProblem();
      if (missing) return missing;
      if (!fs.existsSync(path.join(folder, "settings.json"))) return "Start AERIS first.";
      own = openPrivate(folder, { demo });
      return stranger() ?? (inspect(containers()).some((c) => c.State.Running && c.Config.Labels["com.docker.compose.service"] === "database") ? undefined : "Start AERIS first.");
    },

    /** Asks the database, by default as the user who may check histories and cannot read anything else. */
    sql: (text, { as = "aeris_retention", database = "aeris" } = {}) =>
      docker(compose("exec", "-T", "database", ...psql(database)), { env: environment(), input: `SET ROLE ${as};\n${text}`, timeout: 1_800_000 }),
    /** The same for a question: gives the lines of the answer. */
    ask(question, options) {
      const answer = this.sql(question, options);
      if (answer.code) throw new Error(`The database did not answer: ${clean(answer.err.trim())}`);
      return answer.out.trim().split("\n").filter(Boolean);
    },

    /** Holds one moment of the database, so that a copy and the numbers in it fit together. End it afterwards. */
    async snapshot() {
      const { child, ended, why } = talkTo(...psql("aeris"));
      child.stdin.write(
        "SET idle_in_transaction_session_timeout = 0;\nBEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSELECT 'snapshot ' || pg_export_snapshot();\nSELECT table_name || ' ' || records FROM records_per_table();\n\\echo ready\n",
      );
      let text = "";
      const ready = new Promise((resolve) => child.stdout.on("data", (piece) => (text += piece) && /^ready$/m.test(text) && resolve(true)));
      if (!(await Promise.race([ready, ended.then(() => false)]))) throw new Error(`The database could not be copied: ${why()}`);
      const [[, id], ...records] = text.trim().split("\n").slice(0, -1).map((line) => line.split(" "));
      return { id, records: Object.fromEntries(records.map(([table, n]) => [table, Number(n)])), end: () => child.stdin.end("COMMIT;\n") };
    },
    /** A copy of one database, piece by piece. */
    async *dump(database, snapshot) {
      const { child, ended, why } = talkTo("pg_dump", "-U", "postgres", "--format=custom", ...(snapshot ? [`--snapshot=${snapshot}`] : []), database);
      yield* child.stdout;
      if (await ended) throw new Error(`The database could not be copied: ${why()}`);
    },
    /** Loads such a copy into an empty database. */
    load: (database) => filled(talkTo("pg_restore", "-U", "postgres", "--exit-on-error", "--single-transaction", "-d", database)),

    /** Old versions of AERIS kept no files. */
    hasFiles: () => /[" ]files:\/files\b/.test(fs.readFileSync(path.join(files, "deploy", "compose.yaml"), "utf8")),
    /** All photos and reports in one archive (tar), piece by piece. */
    async *files() {
      const { child, ended, why } = talk(...besideFiles("tar", "-cf", "-", "-C", "/files", "."));
      yield* child.stdout;
      if (await ended) throw new Error(`The photos and reports could not be copied: ${why()}`);
    },
    loadFiles: () => filled(talk(...besideFiles("tar", "-xf", "-", "-C", "/files"))),
    /** Files that are not there, or not what was stored: their numbers. The fingerprints stand in the sealed history. */
    brokenFiles() {
      if (!this.hasFiles()) return { all: 0, broken: [] };
      const kept = this.ask("SELECT storage_key || ' ' || sha256 FROM files_slice(0, 1);");
      const found = quick(...besideFiles("find", "/files", "-type", "f", "!", "-name", "*.*", "-exec", "sha256sum", "{}", "+"));
      if (found.code) throw new Error(`The photos and reports could not be read: ${clean(found.err.trim())}`);
      const now = new Set(found.out.split("\n").map((line) => line.replace(/^(\w+)\s+.*\/([^/]+)$/, "$2 $1")));
      return { all: kept.length, broken: kept.filter((line) => !now.has(line)).map((line) => line.split(" ")[0]) };
    },

    people: () => (fs.existsSync(path.join(folder, "settings.json")) ? openPrivate(folder, { demo }).people() : []),

    /** Returns nothing when everything runs, or a sentence that says what to do. */
    async start({ only, fill, fresh = false } = {}) {
      const began = Date.now();
      const missing = dockerProblem();
      if (missing) return missing;
      own = openPrivate(folder, { demo });
      const problem = stranger() ?? (await busyPort());
      if (problem) return problem;

      const settings = (name) => JSON.parse(fs.readFileSync(path.join(files, "deploy/sign-in", name), "utf8"));
      const made = realm(settings("realm.json"), { website, clientSecret: own.secret("website-client"), people: own.people() });
      own.write("realm.json", JSON.stringify(made, null, 1));
      if (service !== version) own.write("newer-sign-in.yaml", `services: { sign-in: { image: "aeris/sign-in:${service}", pull_policy: never } }\n`);

      // A release never changes, so its programs are built once. The folder may have changed since the last time.
      if (!only && !(version !== "local" && this.isBuilt())) {
        say("  Building AERIS. The first time this takes about 10 minutes, later a few seconds.");
        const built = await long("Building", 60, "build", ...(service === version ? [] : ["backend", "website"]));
        if (built.code) return `AERIS could not be built.\n${clean(tail(built.text, 40))}`;
        say(`  Built, ${clock(built.ms)}`);
      }

      // The database first, because the other programs need their users.
      const again = own.renewed || fresh ? ["--force-recreate"] : [];
      const first = await long("Starting the database", 5, "up", "--detach", "--wait", ...again, "database");
      if (first.code) return `The database did not start.\n${whyNot()}`;
      const users = { owner: "database-owner", app: "database-app", web: "database-web", retention: "database-retention", sign_in: "sign-in-database" };
      const sql = [
        "SET log_min_error_statement = panic;\nSET log_min_duration_statement = -1;",
        ...Object.entries(users).map(([name, secret]) => `\\set ${name} '${own.secret(secret)}'`),
        fs.readFileSync(path.join(files, "backend/db/roles.sql"), "utf8"),
        fs.readFileSync(path.join(files, "deploy/database/setup.sql"), "utf8"),
      ].join("\n");
      const set = docker(compose("exec", "-T", "database", "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres", "-o", "/dev/null"), { env: environment(), input: sql });
      if (set.code) return `The database users could not be set up.\n${clean(set.err)}`;
      await fill?.();
      if (only) return;

      const all = await long("Starting all parts", 10, "up", "--detach", "--wait", "--remove-orphans", ...again);
      const ill = all.code ? sick().map(nameOf) : [];
      if (ill.join() === "scanner") say("  The virus scanner did not start. AERIS works, and new photos and reports wait until it does.");
      else if (all.code) return `One part of AERIS did not start.\n${whyNot() || clean(tail(all.text, 20))}`;
      try {
        const office = path.join(files, "deploy/sign-in/administration.json");
        await matchSettings(this, made, fs.existsSync(office) ? settings("administration.json") : undefined);
      } catch (error) {
        return `The sign-in service did not take its settings. ${clean(error.message)}`;
      }
      say(`  Everything runs, ${clock(Date.now() - began)}`);
    },

    /** New passwords for all programs, and a new key for the sessions. People sign in again, everything else stays. */
    async renewPasswords() {
      const next = word();
      await changeAdministrator(this, next);
      own.setSecret("sign-in-admin", next);
      own.renewSecrets();
      return this.start({ fresh: true });
    },

    /** Are the programs of this version on this computer already? */
    isBuilt: () => ["website", "backend", "sign-in"].every((name) => !docker(["image", "inspect", `aeris/${name}:${version}`]).code),
    /** Builds them without starting anything. */
    async build() {
      own ??= openPrivate(folder, { demo });
      const built = await long("Building", 60, "build");
      return built.code ? `AERIS could not be built.\n${clean(tail(built.text, 40))}` : undefined;
    },

    /** Sends one message to the alert address, from where the real ones come from. */
    testAlert() {
      const script = `const fs = require("node:fs"); fetch(fs.readFileSync("/run/secrets/ALERT_ADDRESS", "utf8").trim(), { method: "POST", redirect: "error", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ text: "AERIS: this is a test. Nothing is wrong. (test)", rule: "test", state: "over", detail: "This is a test. Nothing is wrong.", since: new Date().toISOString(), whatToDo: "nothing" }) })
        .then((r) => console.log(r.ok ? "arrived" : "the address answered " + r.status), () => console.log("nobody answered at this address"));`;
      const sent = quick("exec", "-T", "website", "node", "-e", script);
      return sent.code ? clean(tail(sent.err, 3)) : sent.out.trim();
    },

    /** Starts one program again, as after an update or a crash. */
    async again(service) {
      const down = quick("restart", "--timeout", "10", service);
      const up = down.code ? down : await long(`Starting ${service} again`, 5, "up", "--detach", "--wait", "--no-deps", service);
      if (up.code) return `${service} did not come back.\n${whyNot()}`;
    },

    /** Stops everything and keeps the data. */
    stop() {
      const missing = dockerProblem();
      if (missing) return missing;
      if (!fs.existsSync(path.join(folder, "settings.json"))) return containers().length ? `Docker has containers called ${project}, but this AERIS did not make them. Nothing was changed.` : undefined;
      own = openPrivate(folder, { demo });
      const others = inspect(containers()).filter((c) => c.Config.Labels["aeris.owner"] !== own.owner);
      if (others.length) return stranger();
      const done = quick("down", "--remove-orphans", "--timeout", "30");
      if (done.code) return `Docker could not stop everything.\n${clean(tail(done.err, 10))}`;
    },

    /** Only for a check: removes the data and the private folder of a system that was made for the check. */
    remove() {
      if (project === "aeris" || !own) throw new Error("Only a check system can be removed");
      quick("down", "--volumes", "--remove-orphans", "--timeout", "5");
      fs.rmSync(folder, { recursive: true, force: true });
    },
  };
  // Whoever stops a check in the middle keeps no second AERIS.
  if (project.startsWith(checks)) atTheEnd(() => own && fs.existsSync(folder) && self.remove());
  return self;
}

const checks = "aeris-check-";
/** A name and free ports for a second AERIS, which lives only as long as the check that needs it. */
export async function placeForCheck() {
  const ports = { website: await freePort(), signIn: await freePort(), backend: await freePort(), numbers: await freePort() };
  return { project: checks + randomBytes(3).toString("hex"), ports };
}
