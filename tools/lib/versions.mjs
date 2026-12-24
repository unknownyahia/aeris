// Versions of AERIS. A release is a tag in Git (v0.2.0). Its files are unpacked next to ours, so an older version runs
// with exactly the files it was released with. "folder" is AERIS as it lies in the folder now.
import fs from "node:fs";
import path from "node:path";
import { git } from "./git.mjs";
import { run } from "./shell.mjs";

const numbers = (version) => version.split(".").map(Number);
/** Which one is newer? For sorting, the newest first. */
export const newestFirst = (a, b) => {
  const [x, y] = [numbers(a), numbers(b)];
  return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
};
export const isVersion = (text) => /^\d+\.\d+\.\d+$/.test(text ?? "");

/** All releases that are part of this folder's history, the newest first. */
export const releases = (root) =>
  git(root, "tag", "--merged", "HEAD", "--list", "v*")
    .split("\n")
    .map((tag) => tag.trim().slice(1))
    .filter(isVersion)
    .sort(newestFirst);

/** The point in Git that belongs to a version: the tag of a release, or a commit. */
export const pointOf = (version) => (isVersion(version) ? `v${version}` : version);

/** The folder with the files of a version. It is made when somebody needs it, and it is not part of our Git folder. */
export function filesOf(root, version) {
  if (version === "folder") return root;
  const folder = path.join(root, ".aeris", "versions", version);
  const wanted = git(root, "rev-parse", `${pointOf(version)}^{commit}`).trim();
  const has = fs.existsSync(folder) && run("git", ["rev-parse", "HEAD"], { cwd: folder }).out.trim();
  if (has === wanted) return folder;
  // Git may not know this folder any more, for example when its records came from another copy of AERIS. So we clear it.
  fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  git(root, "worktree", "prune");
  git(root, "worktree", "add", "--quiet", "--detach", folder, wanted);
  return folder;
}

/** Tells two states of the folder apart, so nobody runs new code over real data without a backup. */
export const nameOf = (root, version) => (version === "folder" ? `folder ${git(root, "rev-parse", "--short=10", "HEAD").trim()}` : version);

/** Which version to start. Demo data may meet unfinished work, real data only a release. */
export function toStart(root, { demo, stay, fresh = false }) {
  if (stay && !fresh) return stay;
  return demo ? "folder" : (releases(root)[0] ?? "folder");
}
/** The version to go back to, or nothing. One that has worked on this computer comes first. */
export function before(root, now, worked = []) {
  const older = releases(root).filter((version) => !isVersion(now) || newestFirst(version, now) > 0);
  return older.find((version) => worked.includes(version)) ?? older[0];
}

/** The commit before the database changed the last time, or nothing. The first drill uses it, as long as there is no release. */
export function beforeLastMigration(root) {
  const last = git(root, "log", "-1", "--format=%H", "--", migrations).trim();
  return run("git", ["rev-parse", "--verify", "--quiet", "--short=10", `${last}^`], { cwd: root }).out.trim();
}

const migrations = "backend/src/main/resources/db/migration";
const programs = ["backend/src/main/java", "website/src"];
const without = (sql) => sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

const first = (version) => version.split(".")[0];
/**
 * Does this folder's database leave the last release behind on purpose? Then one of the new files begins with
 * "-- No way back to versions 1.x:" and the reason, and the next version gets a new first number.
 */
export function leavesBehind(root, since = releases(root)[0]) {
  if (!since) return false;
  const known = run("git", ["ls-tree", "-r", "--name-only", pointOf(since)], { cwd: root }).out.split(/\r?\n/).map((file) => path.basename(file));
  return fs
    .readdirSync(path.join(root, migrations))
    .filter((file) => file.startsWith("V") && !known.includes(file))
    .some((file) => fs.readFileSync(path.join(root, migrations, file), "utf8").startsWith(`-- No way back to versions ${first(since)}.x:`));
}
/** Has this version a new first number? Only then may it leave the one before behind. */
export const isNewKind = (version, since) => first(version) !== first(since);

/**
 * What would hurt the last release when this folder's database meets it. A release only adds: whatever an older program
 * still uses goes away one release later. Returns sentences, and none when everything is fine.
 */
export function migrationProblems(root, since = releases(root)[0]) {
  if (!since || leavesBehind(root, since)) return [];
  const point = pointOf(since);
  const inUse = (word) => {
    const found = run("git", ["grep", "-l", "-w", "-i", "-F", word, point, "--", ...programs], { cwd: root }).out.trim().split("\n")[0];
    return found && path.basename(found.slice(point.length + 1));
  };
  const found = [];
  // The fingerprint of a sealed record covers its whole row, so with another shape no old seal fits any more.
  const everyLine = run("git", ["grep", "-h", "-e", "", point, "--", migrations], { cwd: root }).out;
  const sealed = new Set(
    [...without(everyLine).matchAll(/\bON\s+(\w+)\b[^;]*\bEXECUTE\s+FUNCTION\s+seal_\w+\(/gi)].map((m) => m[1]),
  );
  /** Added, changed and removed files since then, also those that Git does not know yet. */
  const changed = (files) => [
    ...git(root, "diff", "--name-status", "--no-renames", point, "--", files).split("\n").filter(Boolean).map((line) => line.split("\t")),
    ...git(root, "ls-files", "--others", "--exclude-standard", "--", files).split("\n").filter(Boolean).map((file) => ["A", file]),
  ];
  // A program does not start with a database that was filled from an R file which it does not have.
  for (const [state, file] of changed(`${path.dirname(migrations)}/*R__*.sql`)) {
    const name = path.basename(file);
    if (state === "A") found.push(`${name} is new, and version ${since} would not start any more after it. Write it as a V file with the next number.`);
    if (state === "D") found.push(`${name} was part of version ${since} and is gone now, so AERIS would not start with a database of that version. Put it back.`);
  }
  for (const [state, file] of changed(`${migrations}/V*.sql`)) {
    const name = path.basename(file);
    if (state !== "A") {
      found.push(`${name} was part of version ${since} and is ${state === "D" ? "gone" : "changed"} now. Put it back, and write a new one with the next number.`);
      continue;
    }
    const sql = without(fs.readFileSync(path.join(root, file), "utf8"));
    const say = (what, word) => {
      const where = inUse(word.replace(/"/g, ""));
      if (where) found.push(`${name} ${what}, and version ${since} still uses it (${where}). Keep it until the release after this one.`);
    };
    for (const [, kind, thing] of sql.matchAll(/\bDROP\s+(TABLE|VIEW|FUNCTION|SEQUENCE)\s+(?:IF\s+EXISTS\s+)?"?([\w.]+)/gi)) say(`removes the ${kind.toLowerCase()} ${thing}`, thing.split(".").pop());
    for (const [, table, change] of sql.matchAll(/\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?"?([\w.]+)"?\s+([^;]+);/gi)) {
      for (const [, column] of change.matchAll(/\bDROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?"?(\w+)/gi)) say(`removes ${table}.${column}`, column);
      for (const [, column] of change.matchAll(/\bRENAME\s+COLUMN\s+"?(\w+)"?\s+TO\b/gi)) say(`gives ${table}.${column} another name`, column);
      if (sealed.has(table.split(".").pop()) && /\b(ADD|DROP|RENAME)\s+COLUMN\b|\bTYPE\b/i.test(change))
        found.push(`${name} gives the sealed table ${table} another shape, and then no seal of an old record fits any more. Put new facts into a table of their own.`);
      if (/^\s*RENAME\s+TO\b/i.test(change)) say(`gives the table ${table} another name`, table);
      for (const [, column] of change.matchAll(/\bALTER\s+(?:COLUMN\s+)?"?(\w+)"?\s+(?:SET\s+DATA\s+)?TYPE\b/gi)) say(`changes the kind of ${table}.${column}`, column);
      for (const [, column] of change.matchAll(/\bALTER\s+(?:COLUMN\s+)?"?(\w+)"?\s+SET\s+NOT\s+NULL\b/gi)) say(`demands a value in ${table}.${column}`, table);
      for (const [part, column] of change.matchAll(/\bADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?[^,]*/gi))
        if (/\bNOT\s+NULL\b/i.test(part) && !/\b(DEFAULT|GENERATED)\b/i.test(part)) say(`adds ${table}.${column} without a value for new rows of the old program`, table);
    }
  }
  return found;
}

const top = "# What is new in AERIS\n\nThe newest version stands first.\n";
const waiting = "## Next";
const changelog = (root) => path.join(root, "CHANGELOG.md");
/** What stands under "Next" in CHANGELOG.md: whoever changes something that people notice writes a line there. */
export function news(root) {
  const text = fs.existsSync(changelog(root)) ? fs.readFileSync(changelog(root), "utf8").replaceAll("\r\n", "\n") : "";
  const from = text.indexOf(`\n${waiting}\n`);
  if (from < 0) return "";
  const rest = text.slice(from + waiting.length + 2);
  const next = rest.search(/^## /m);
  return (next < 0 ? rest : rest.slice(0, next)).trim();
}
/** The lines under "Next" become the chapter of this version. */
export function closeChapter(root, version, date) {
  const lines = news(root);
  const old = fs.readFileSync(changelog(root), "utf8").replaceAll("\r\n", "\n").replace(`\n${waiting}\n`, "\n").slice(top.length).replace(lines, "").trim();
  fs.writeFileSync(changelog(root), `${top}\n## ${version}, ${date}\n\n${lines}\n${old ? `\n${old}\n` : ""}`);
}
