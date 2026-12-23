// "aeris rollback --drill": the whole life of a version, under other names. An older AERIS starts, people write records,
// the new one takes over, people write more, and then the old one comes back. Every record must still be there.
import { randomBytes } from "node:crypto";
import { apiAs } from "./entrance.mjs";
import { clock } from "./shell.mjs";
import { freePorts, system } from "./system.mjs";
import { filesOf } from "./versions.mjs";

// Not records of people: simulated flights, and what AERIS notes about itself.
const passing = /^(simulated_|background_job|uptime_day|system_alert|history_checkpoint|flyway_|idempotent)/;

/** The key of every record, as "table key". Asked as the administrator, because no other user may see everything. */
export function keysOf(aeris) {
  const tables = aeris.ask(
    `SELECT c.relname || ' ' || string_agg(format('%I::text', a.attname), ' || '','' || ' ORDER BY k.n)
       FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid JOIN pg_namespace s ON s.oid = c.relnamespace AND s.nspname = 'public'
       CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(attnum, n) JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
      WHERE i.indisprimary AND c.relkind = 'r' GROUP BY c.relname ORDER BY c.relname;`,
    { as: "postgres" },
  );
  const wanted = tables.map((line) => [line.slice(0, line.indexOf(" ")), line.slice(line.indexOf(" ") + 1)]).filter(([table]) => !passing.test(table));
  return new Set(aeris.ask(`${wanted.map(([table, key]) => `SELECT '${table} ' || ${key} FROM "${table}"`).join("\nUNION ALL ")};`, { as: "postgres" }));
}
/** What is in the first list and not in the second one. */
export const missing = (before, after) => [...before].filter((key) => !after.has(key));

/** Uses AERIS like people do: reads, enters a test, adds a fleet. Gives back what it wrote. */
export async function useIt(aeris, mark) {
  const people = Object.fromEntries(aeris.own.people().map((p) => [p.username, p]));
  const owner = await apiAs(aeris, people.khalid);
  const sami = await apiAs(aeris, people.sami);
  const list = await sami("GET", "/parts?category=BATTERY&where=INSTALLED&limit=10");
  if (!list.items.length) throw new Error("The list of batteries is empty");
  const battery = await sami("GET", `/parts/${list.items[0].id}`);
  const device = (await sami("GET", "/sources")).items.find((s) => s.kind === "BENCH_TESTER" && s.active);
  const protocol = (await sami("GET", "/test-protocols")).items.find((p) => p.status === "ACTIVE");
  if (!device || !protocol) throw new Error("There is no test device or no protocol");
  const fleet = await owner("POST", "/fleets", { code: `DRILL-${mark}`, name: `Drill ${mark}` });
  const test = await sami("POST", `/parts/${battery.id}/evidence`, {
    kind: "CAPACITY_TEST",
    place: "ON_BENCH",
    observedAt: new Date(Date.now() - 60_000).toISOString(),
    sourceId: device.id,
    protocol: { code: protocol.code, version: protocol.version },
    values: [
      { property: "DISCHARGE_CAPACITY", value: 33.3, unit: "Ah", uncertainty: 0.4 },
      { property: "DISCHARGE_ENERGY", value: 1700, unit: "Wh" },
      { property: "DISCHARGE_CURRENT", value: 8.2, unit: "A" },
      { property: "CUTOFF_VOLTAGE", value: 42, unit: "V" },
      { property: "TEMPERATURE_START", value: 22.5, unit: "degC" },
      { property: "TEMPERATURE_MAX", value: 31, unit: "degC" },
    ],
  });
  if (!test.health) throw new Error("A test was saved, and AERIS gave no health for it");
  return { fleet: fleet.id, test: test.evidence.id };
}

export async function drill(root, { old, say = console.log } = {}) {
  const began = Date.now();
  const place = { project: `aeris-check-${randomBytes(3).toString("hex")}`, ports: await freePorts(), say: () => {} };
  const files = filesOf(root, old);
  const older = system(root, { ...place, files, version: old });
  const newer = system(root, place);
  const olderAgain = system(root, { ...place, files, version: old, signIn: newer.version });
  let failed = 0;
  let last = newer;
  const step = async (title, work) => {
    if (failed) return;
    const at = Date.now();
    let wrong;
    try {
      wrong = await work();
    } catch (error) {
      wrong = String(error.message ?? error);
    }
    say(`  ${wrong ? "FAILED" : "ok    "} ${title}, ${clock(Date.now() - at)}`);
    if (wrong) {
      failed++;
      say(String(wrong).replace(/^/gm, "         "));
    }
  };
  const start = async (one) => {
    last = one;
    return one.start();
  };
  /** Nothing that was there before may be gone, and every seal must still fit. */
  const complete = (before, aeris) => {
    const now = keysOf(aeris);
    const gone = missing(before, now);
    if (gone.length) return `${gone.length} records are gone, for example ${gone.slice(0, 3).join(" | ")}`;
    const [broken] = aeris.ask("SELECT count(*) FROM history_chain c, LATERAL check_history(c.asset_id);", { as: "postgres" });
    return broken === "0" ? undefined : `${broken} records no longer fit their seal`;
  };
  let first, second;
  try {
    await step(`The old version (${old}) starts and is used`, async () => (await start(older)) ?? void (await useIt(older, "ONE"), (first = keysOf(older))));
    await step("The new version takes over, and every record is there", async () => (await start(newer)) ?? complete(first, newer));
    await step("People work with the new version", async () => void (await useIt(newer, "TWO"), (second = keysOf(newer))));
    await step("The old version comes back, and every record is there, also the new ones", async () => (await start(olderAgain)) ?? complete(second, olderAgain));
    await step("People work with the old version again", async () => void (await useIt(olderAgain, "THREE")));
    await step("This drill would notice a missing record", () => {
      const all = keysOf(olderAgain);
      olderAgain.ask("DELETE FROM fleet WHERE code = 'DRILL-TWO';", { as: "postgres" });
      const gone = missing(all, keysOf(olderAgain));
      return gone.length === 1 && gone[0].startsWith("fleet ") ? undefined : `One fleet was removed, and the drill found: ${gone.join(", ") || "nothing"}`;
    });
    if (!failed) say(`\nGoing back works. It took ${clock(Date.now() - began)}, and no record was lost.`);
    return failed ? 1 : 0;
  } finally {
    last.remove();
  }
}
