// "aeris backup" and "aeris restore". A backup is one encrypted file with both databases, all photos and reports, and
// what a new computer needs to open them again. Nothing readable ever touches the disk.
import fs from "node:fs";
import path from "node:path";
import { BackupProblem, check, look, nameOfKey, seal, unseal } from "./sealed-file.mjs";

const day = 86_400_000;
const pattern = /^aeris-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\.backup$/;
const stamp = (date) => date.toISOString().replace(/[-:]|\.\d+/g, "");
const madeAt = (name) => {
  const [, y, mo, d, h, mi, s] = name.match(pattern) ?? [];
  return y ? Date.UTC(y, mo - 1, d, h, mi, s) : null;
};

/**
 * Which files may go: everything but the last two days, and the newest of the last 7 days, 4 weeks and 12 months that have
 * one. The two days, because somebody may notice only tomorrow what went wrong this morning.
 */
export function tooMany(names) {
  const mine = names.filter((name) => madeAt(name) != null).sort().reverse();
  const kept = new Set(mine.filter((name) => madeAt(mine[0]) - madeAt(name) < 2 * day));
  const keep = (count, group) => {
    const seen = new Set();
    for (const name of mine) {
      const key = group(new Date(madeAt(name)));
      if (seen.has(key)) continue;
      if (seen.size === count) break;
      seen.add(key);
      kept.add(name);
    }
  };
  keep(7, (d) => d.toISOString().slice(0, 10));
  keep(4, (d) => Math.floor((d.getTime() / day + 3) / 7)); // weeks begin on Monday
  keep(12, (d) => d.toISOString().slice(0, 7));
  return mine.filter((name) => !kept.has(name));
}

/** The files in a folder, the newest first. */
export const backupsIn = (folder) =>
  !fs.existsSync(folder)
    ? []
    : fs
        .readdirSync(folder)
        .filter((name) => madeAt(name) != null)
        .sort()
        .reverse()
        .map((name) => ({ name, file: path.join(folder, name), made: new Date(madeAt(name)) }));

const once = (value) => [Buffer.from(typeof value === "string" ? value : JSON.stringify(value))];

/**
 * Makes one backup of a running AERIS. All of it shows the same moment: the numbers of records are counted in the
 * snapshot that is copied. Returns { file, size, seconds, records }.
 */
export async function backup(aeris, folder, { now = new Date() } = {}) {
  const began = Date.now();
  const key = aeris.own.secret("backup-key");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `aeris-${stamp(now)}.backup`);
  const half = `${file}.part`;
  fs.rmSync(half, { force: true });
  const snapshot = await aeris.snapshot();
  try {
    const about = { made: now.toISOString(), version: aeris.version, demo: aeris.own.demo, records: snapshot.records };
    const { size, sha256 } = await seal(
      half,
      key,
      [
        { name: "about.json", from: once(about) },
        { name: "private.json", from: once(aeris.own.forBackup()) },
        { name: "aeris.dump", from: aeris.dump("aeris", snapshot.id) },
        { name: "sign-in.dump", from: aeris.dump("aeris_sign_in") },
        // After the database: a file never changes, and it is there before the database knows it.
        ...(aeris.hasFiles() ? [{ name: "files.tar", from: aeris.files() }] : []),
      ],
      { made: now },
    );
    await check(half, key); // read once from the disk, so a broken disk is noticed today
    fs.renameSync(half, file);
    fs.writeFileSync(`${file}.sha256`, `${sha256}  ${path.basename(file)}\n`);
    for (const name of tooMany(fs.readdirSync(folder))) for (const old of [name, `${name}.sha256`]) fs.rmSync(path.join(folder, old), { force: true });
    aeris.sql(
      `INSERT INTO background_job (name, night, started_at, finished_at, said, done_until) VALUES ('backup', current_date, to_timestamp(${began / 1000}), clock_timestamp(), '${path.basename(file)}, ${megabytes(size)}', current_date)
       ON CONFLICT (name) DO UPDATE SET night = excluded.night, started_at = excluded.started_at, finished_at = excluded.finished_at, said = excluded.said, done_until = excluded.done_until;`,
    );
    return { file, size, seconds: (Date.now() - began) / 1000, records: snapshot.records };
  } finally {
    snapshot.end();
    fs.rmSync(half, { force: true });
  }
}
export const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

/** Reads a backup completely before anything is changed. Returns what is in it. */
export async function open(file, key) {
  const { parts, found } = await check(file, key, ["about.json", "private.json"]);
  for (const name of ["about.json", "private.json", "aeris.dump", "sign-in.dump"])
    if (!parts.includes(name)) throw new BackupProblem(`The backup is not complete: ${name} is missing.`);
  return { about: JSON.parse(found["about.json"]), secrets: JSON.parse(found["private.json"]) };
}

/** Loads both databases and the files. Runs between the start of the empty database and the start of everything else. */
export async function fill(aeris, file, key) {
  const target = { "aeris.dump": () => aeris.load("aeris"), "sign-in.dump": () => aeris.load("aeris_sign_in"), "files.tar": () => aeris.loadFiles() };
  let load;
  for await (const step of unseal(file, key)) {
    if (step.name) load = target[step.name]?.();
    else if (step.bytes) await load?.write(step.bytes);
    else await load?.end();
  }
}

/** The question whether a copy is as good as the original. Returns the differences in plain words. */
export function compare(records, copy) {
  const found = [];
  for (const table of new Set([...Object.keys(records), ...Object.keys(copy)]))
    if (records[table] !== copy[table]) found.push(`${table}: ${records[table] ?? "no"} records in the original, ${copy[table] ?? "no"} in the copy`);
  return found;
}

/** `aeris restore --check`: a fresh backup, a second AERIS made from it, and a comparison. Then everything goes away. */
export async function restoreCheck({ aeris, copy, folder, say }) {
  const began = Date.now();
  const made = await backup(aeris, folder);
  say(`  ok     A fresh backup, ${megabytes(made.size)}`);
  const key = aeris.own.secret("backup-key");
  try {
    const { about } = await open(made.file, key);
    const wrong = await copy.start({ only: "database", fill: () => fill(copy, made.file, key) });
    if (wrong) return { wrong: [wrong] };
    say("  ok     Restored into a second, empty AERIS");
    const count = (which) => Object.fromEntries(which.ask("SELECT table_name || ' ' || records FROM records_per_table();").map((row) => row.split(" ")).map(([table, n]) => [table, Number(n)]));
    const differences = compare(about.records, count(copy));
    const people = (which) => which.ask("SELECT count(*) FROM user_entity;", { database: "aeris_sign_in", as: "postgres" })[0];
    if (people(aeris) !== people(copy)) differences.push("The accounts of the sign-in service are not the same.");
    const total = Object.values(about.records).reduce((a, b) => a + b, 0);
    if (!differences.length) say(`  ok     ${total.toLocaleString("en-GB")} records in ${Object.keys(about.records).length} tables are the same`);
    const files = copy.brokenFiles();
    if (files.broken.length) differences.push(`${files.broken.length} of ${files.all} photos and reports are not the same.`);
    else if (files.all) say(`  ok     ${files.all} photo${files.all === 1 ? "" : "s"} and reports are the same, byte by byte`);
    const broken = copy.ask("SELECT h || ', record ' || p.position_in_chain || ': ' || p.problem FROM (SELECT h FROM history_slice(0, 1) h ORDER BY random() LIMIT 50) x, LATERAL check_history(x.h) p;");
    if (!broken.length) say("  ok     50 histories checked, all intact");
    return { wrong: [...differences, ...broken], seconds: (Date.now() - began) / 1000 };
  } finally {
    copy.remove();
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

/** Finds the key of a backup: the one of this computer, or the one that somebody types. */
export async function keyFor(file, own, ask) {
  const { key, made } = await look(file);
  if (own && nameOfKey(own) === key) return own;
  return ask(`This backup is from ${made.toLocaleString("en-GB", { timeZone: "Asia/Qatar" })}. Type its key (${key}): `);
}
