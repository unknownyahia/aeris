// A throwaway PostgreSQL 17 for the tests. It gets its own random name, port and password,
// and only this one is ever removed. Other databases and containers on this computer are never touched.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { atTheEnd, run, runLogged, windows } from "./shell.mjs";

const image = "postgres:17-alpine";
const fast = ["-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off", "-c", "jit=off"];
const user = "aeris_test";

/** Starts the database and returns how to reach it, or an explanation in plain words. */
export async function startDatabase(root, { onWait = () => {} } = {}) {
  const id = randomBytes(4).toString("hex");
  const name = `aeris-test-pg-${id}`;
  const password = randomBytes(18).toString("hex");
  const folder = path.join(root, ".aeris", "database");
  fs.mkdirSync(folder, { recursive: true });
  const started = process.env.AERIS_TEST_DATABASE
    ? existing(process.env.AERIS_TEST_DATABASE)
    : ((await inDocker(root, name, password, onWait)) ?? (await fromInstallation(folder, name, password)));
  if (!started || started.problem) {
    return {
      problem:
        started?.problem ??
        "The tests need a database. Start Docker Desktop and try again. Other containers are left alone.",
    };
  }
  // The tests refuse any database whose address does not look like a throwaway one.
  const hosts = path.join(folder, `hosts-${id}`);
  fs.writeFileSync(hosts, `127.0.0.1 ${name}\n127.0.0.1 localhost\n`);
  const make = (database) => started.sql("postgres", `CREATE DATABASE ${database}`);
  const drop = (database) => started.sql("postgres", `DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  const stop = () => {
    forget();
    started.stop();
    fs.rmSync(hosts, { force: true });
  };
  const forget = atTheEnd(stop);
  return {
    name,
    async fresh(database) {
      drop(database);
      const made = make(database);
      if (made.code) throw new Error(made.err || made.out);
    },
    sql: started.sql,
    environment(database) {
      return {
        SPRING_DATASOURCE_URL: `jdbc:postgresql://${name}:${started.port}/${database}`,
        SPRING_DATASOURCE_USERNAME: started.user ?? user,
        SPRING_DATASOURCE_PASSWORD: password,
      };
    },
    /** For the tests of the website. They get the rights of the website's own user and nothing more. */
    website(database) {
      return {
        DATABASE_HOST: "127.0.0.1",
        DATABASE_PORT: String(started.port),
        DATABASE_NAME: database,
        DATABASE_USER: started.user ?? user,
        DATABASE_PASSWORD: password,
        PGOPTIONS: "-c role=aeris_web",
      };
    },
    // Relative to backend, where Maven runs, so spaces in the folder name do no harm.
    javaOption: `-Djdk.net.hosts.file=../.aeris/database/hosts-${id}`,
    stop,
  };
}

async function inDocker(root, name, password, onWait) {
  const info = run("docker", ["info", "--format", "{{.OSType}}"], { timeout: 20_000 });
  if (info.code || info.out.trim() !== "linux") return null;
  if (run("docker", ["image", "inspect", image], { timeout: 20_000 }).code) {
    onWait("Downloading PostgreSQL (only the first time)");
    const pull = await runLogged("docker", ["pull", image], {
      log: path.join(root, ".aeris/logs/docker-pull.log"),
      title: "Downloading PostgreSQL",
      minutes: 20,
    });
    if (pull.code) return { problem: "PostgreSQL could not be downloaded. Check the internet connection." };
  }
  const made = run("docker", [
    ...["run", "--detach", "--rm", "--name", name, "--label", "aeris.test=throwaway"],
    ...["--env", `POSTGRES_USER=${user}`, "--env", `POSTGRES_PASSWORD=${password}`],
    ...["--publish", "127.0.0.1::5432", "--tmpfs", "/var/lib/postgresql/data:rw,size=2g", image, ...fast],
  ]);
  if (made.code) return { problem: `Docker could not start the test database: ${made.err.trim()}` };
  const stop = () => run("docker", ["rm", "--force", name]);
  const sql = (database, text) =>
    run("docker", ["exec", "-i", name, "psql", "-h", "127.0.0.1", "-U", user, "-d", database, ...psqlOptions], {
      input: text,
    });
  const ready = await waitFor(() => sql("postgres", "SELECT 1").code === 0);
  const port = run("docker", ["port", name, "5432/tcp"]).out.match(/:(\d+)/)?.[1];
  if (!ready || !port) {
    stop();
    return { problem: "The test database did not start within a minute." };
  }
  return { port, sql, stop };
}

const psqlOptions = ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-f", "-"];

/** Without Docker: PostgreSQL 17 programs that are already on this computer. */
async function fromInstallation(folder, name, password) {
  const suffix = windows ? ".exe" : "";
  const places = [
    process.env.AERIS_POSTGRES_BIN,
    "/usr/lib/postgresql/17/bin",
    "/opt/homebrew/opt/postgresql@17/bin",
    path.join(process.env.ProgramFiles ?? "C:\\Program Files", "PostgreSQL", "17", "bin"),
  ];
  const bin = places.find((place) => place && fs.existsSync(path.join(place, `initdb${suffix}`)));
  if (!bin || (!windows && process.getuid?.() === 0)) return null; // PostgreSQL refuses to run as root
  const program = (tool) => path.join(bin, tool + suffix);
  const data = path.join(folder, name);
  const secret = path.join(folder, `${name}.txt`);
  fs.writeFileSync(secret, password, { mode: 0o600 });
  const init = run(program("initdb"), ["-D", data, "-U", user, "-A", "scram-sha-256", `--pwfile=${secret}`, "-E", "UTF8", "--locale=C"]);
  fs.rmSync(secret, { force: true });
  if (init.code) return { problem: `The test database could not be created: ${init.err.trim()}` };
  const port = await freePort();
  const options = `-p ${port} -c listen_addresses=127.0.0.1 ${windows ? "" : `-c unix_socket_directories='' `}${fast.join(" ")}`;
  const begin = run(program("pg_ctl"), ["-D", data, "-o", options, "-l", path.join(folder, `${name}.log`), "-w", "start"], {
    stdio: "ignore",
  });
  if (begin.code) return { problem: "The test database did not start." };
  return {
    port,
    sql: (database, text) =>
      run(program("psql"), ["-h", "127.0.0.1", "-p", String(port), "-U", user, "-d", database, ...psqlOptions], {
        input: text,
        env: { PGPASSWORD: password },
      }),
    stop: () => {
      run(program("pg_ctl"), ["-D", data, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
      fs.rmSync(data, { recursive: true, force: true });
    },
  };
}

const migrationFolder = (root) => path.join(root, "backend/src/main/resources/db/migration");
export const hasMigrations = (root) => fs.existsSync(migrationFolder(root));

/** Loads all migrations into a new, empty database, the same way as the backend does. Returns what went wrong. */
export async function fillDatabase(root, db, name) {
  const at = (file) => path.join(root, "backend", file);
  const folder = migrationFolder(root);
  await db.fresh(name);
  const number = (file) => Number(file.match(/^V(\d+)__/)?.[1] ?? 1e6);
  // First the numbered ones, then the repeatable ones, as Flyway does.
  const migrations = fs
    .readdirSync(folder)
    .filter((file) => /^(?:V\d+|R)__.*\.sql$/.test(file))
    .sort((a, b) => number(a) - number(b) || a.localeCompare(b));
  for (const file of [at("db/roles.sql"), ...migrations.map((n) => path.join(folder, n)), at("src/test/resources/db/test/R__things_to_test_with.sql")]) {
    const r = db.sql(name, `BEGIN;\n${fs.readFileSync(file, "utf8")}\nCOMMIT;`);
    if (r.code) return `${path.basename(file)}: ${r.err}`;
  }
}

/**
 * What happens to a customer: a database of an older release with its demo in it, and then today's migrations on top.
 * Every record of it was sealed before the update, so afterwards every seal has to fit. A new column in a sealed table, for
 * example, changes the fingerprint of every old record. Returns what went wrong, or how many records were looked at.
 */
export async function updateDatabase(root, db, name, release, { more = "" } = {}) {
  const git = (...args) => {
    const r = run("git", args, { cwd: root });
    if (r.code) throw new Error(`Git does not know this: ${r.err.trim()}`);
    return r.out;
  };
  const nameIn = (file) => path.basename(file);
  const number = (file) => Number(nameIn(file).match(/^V(\d+)__/)?.[1] ?? 1e6);
  const inOrder = (files) => files.sort((a, b) => number(a) - number(b) || a.localeCompare(b));
  // Wherever the files lay in that release.
  const all = git("ls-tree", "-r", "--name-only", release).split(/\r?\n/);
  const old = all.filter((file) => /(?:^|\/)src\/main\/resources\/db\/(?:migration|demo)\/[VR][^/]*\.sql$/.test(file));
  const known = new Set(old.map(nameIn));
  const place = migrationFolder(root);
  const now = fs.readdirSync(place).map((file) => path.join(place, file));
  const then = (file) => [file, git("show", `${release}:${file}`)];
  const today = (file) => [file, fs.readFileSync(file, "utf8")];
  await db.fresh(name);
  const steps = [
    then(all.find((file) => /(?:^|\/)db\/roles\.sql$/.test(file))),
    ...inOrder(old.filter((file) => nameIn(file).startsWith("V"))).map(then),
    ...old.filter((file) => file.includes("/demo/")).sort().map(then),
    ...inOrder(now.filter((file) => nameIn(file).startsWith("V") && !known.has(nameIn(file)))).map(today),
    ["more", more],
    ...now.filter((file) => nameIn(file).startsWith("R__")).map(today),
  ];
  for (const [file, text] of steps) {
    const r = db.sql(name, `BEGIN;\n${text.replaceAll("${demo_issuer}", "demo")}\nCOMMIT;`);
    if (r.code) return { problem: `${path.basename(file)}: ${r.err}` };
  }
  const looked = db.sql(
    name,
    `SELECT 'broken ' || p.table_name || ', ' || p.problem || ': ' || count(*) FROM (SELECT history_slice(0, 1) AS h) x, LATERAL check_history(x.h) p GROUP BY p.table_name, p.problem;
     SELECT 'records ' || count(*) FROM history_seal;`,
  );
  const broken = looked.out.split(/\r?\n/).filter((line) => line.startsWith("broken "));
  if (looked.code || broken.length) return { problem: broken.join("\n") || looked.err };
  return { records: Number(looked.out.match(/records (\d+)/)?.[1] ?? 0) };
}

/** For servers that already run a private test cluster: AERIS_TEST_DATABASE=user@127.0.0.1:port, without a password. */
function existing(text) {
  const [, who, port] = text.match(/^(\w+)@127\.0\.0\.1:(\d+)$/) ?? [];
  if (!port) return { problem: "AERIS_TEST_DATABASE must look like user@127.0.0.1:port" };
  return {
    user: who,
    port,
    sql: (database, input) => run("psql", ["-h", "127.0.0.1", "-p", port, "-U", who, "-d", database, ...psqlOptions], { input }),
    stop: () => {},
  };
}

async function waitFor(test, seconds = 60) {
  for (let i = 0; i < seconds * 2; i++) {
    if (test()) return true;
    await new Promise((next) => setTimeout(next, 500));
  }
  return false;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}
