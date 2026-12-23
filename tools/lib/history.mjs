// "aeris verify-history": proves that nobody changed old records behind the back of AERIS.
// Every night the backend writes one fingerprint of all histories into a file outside the database. This program works the
// same fingerprints out again from the database of today and compares. It is separate from the backend on purpose.
import fs from "node:fs";

const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Qatar" });

/** Reads the file. A line that nobody can read is a finding too, and never skipped in silence. */
export function readCheckpoints(text) {
  return text
    .split("\n")
    .map((line, i) => ({ line: line.trim(), number: i + 1 }))
    .filter(({ line }) => line)
    .map(({ line, number }) => {
      try {
        const { takenAt, fingerprint } = JSON.parse(line);
        // Both go into a question to the database, so only the exact form is accepted.
        if (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?Z$/.test(takenAt) && /^[0-9a-f]{64}$/.test(fingerprint)) return { number, takenAt, fingerprint };
      } catch {
        // falls through to the same answer
      }
      return { number, unreadable: true };
    });
}

/** Lines that do not fit, as spans: whoever changed a record broke every checkpoint from its day until the change. */
export function spans(lines) {
  const found = [];
  lines.forEach((line, i) => {
    if (line.fits !== false) return;
    if (found.at(-1)?.to === i - 1) found.at(-1).to = i;
    else found.push({ from: i, to: i });
  });
  return found.map(({ from, to }) => ({ first: lines[from], last: lines[to], next: lines[to + 1] }));
}

/**
 * Returns 0 when everything fits, and 1 when a person has to look. `sql` answers one question to the database, and `files`
 * compares every photo and report with its fingerprint in the history.
 */
export function verifyHistory({ sql, file, say, files }) {
  if (!fs.existsSync(file)) {
    say(`\nThere is no file with checkpoints at\n  ${file}\nAERIS writes the first one a minute after it has started, and then one every night.`);
    return 1;
  }
  const ask = (question) => {
    const answer = sql(question);
    if (answer.code) throw new Error(`The database did not answer: ${answer.err.trim()}`);
    return answer.out.trim().split("\n").filter(Boolean);
  };
  const lines = readCheckpoints(fs.readFileSync(file, "utf8"));
  const readable = lines.filter((l) => !l.unreadable);
  say(`\nComparing ${lines.length} checkpoint${lines.length === 1 ? "" : "s"} with the database:`);
  // In small portions, so a file of many years does not become one huge question.
  for (let i = 0; i < readable.length; i += 50) {
    const portion = readable.slice(i, i + 50);
    const values = portion.map((l) => `(${l.number}, timestamptz '${l.takenAt}')`).join(", ");
    const now = new Map(ask(`SELECT v.n || ' ' || f.fingerprint FROM (VALUES ${values}) v (n, at), LATERAL history_fingerprint_at(v.at) f;`).map((row) => row.split(" ")));
    for (const line of portion) line.fits = now.get(String(line.number)) === line.fingerprint;
  }
  const histories = Number(ask("SELECT count(*) FROM history_slice(0, 1);")[0]);
  const broken = ask("SELECT h || ', record ' || p.position_in_chain || ' (' || p.table_name || '): ' || p.problem FROM history_slice(0, 1) h, LATERAL check_history(h) p ORDER BY 1 LIMIT 200;");

  const unreadable = lines.filter((l) => l.unreadable);
  const wrong = spans(readable);
  for (const l of unreadable) say(`  FAILED Line ${l.number} of the file cannot be read.`);
  for (const { first, last, next } of wrong) {
    say(`  FAILED The checkpoint${first === last ? "" : "s"} from ${day(first.takenAt)}${first === last ? "" : ` to ${day(last.takenAt)}`} do${first === last ? "es" : ""} not fit.`);
    say(`         A record that was saved before ${day(first.takenAt)} was changed ${next ? `between ${day(last.takenAt)} and ${day(next.takenAt)}` : `after ${day(last.takenAt)}`}.`);
  }
  if (readable.length && !wrong.length) say(`  ok     All checkpoints from ${day(readable[0].takenAt)} to ${day(readable.at(-1).takenAt)} fit. Nobody has changed a record that is older.`);
  if (broken.length) {
    say(`  FAILED ${broken.length === 200 ? "At least 200" : broken.length} record${broken.length === 1 ? "" : "s"} do not fit their own seal:`);
    for (const row of broken.slice(0, 20)) say(`         ${row}`);
  } else say(`  ok     ${histories} histories checked, every record fits its seal.`);
  const { all, broken: lost } = files?.() ?? { all: 0, broken: [] };
  if (lost.length) {
    say(`  FAILED ${lost.length} of ${all} photos and reports are missing or were changed. Their numbers:`);
    for (const id of lost.slice(0, 20)) say(`         ${id}`);
  } else if (all) say(`  ok     ${all} photos and reports are still what they were.`);
  const good = !unreadable.length && !wrong.length && !broken.length && !lost.length;
  say(good ? "\nThe history is intact." : "\nSomebody has to look at this. What to do stands in docs/protected-history.md.");
  return good ? 0 : 1;
}
