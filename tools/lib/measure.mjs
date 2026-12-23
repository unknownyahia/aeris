// "aeris measure": how good is AERIS, in numbers that a program can measure. It starts a second AERIS, fills it with the
// largest customer we can imagine today, uses it with twenty people at once, and removes it. docs/learning/numbers.md
// shows the result. The goals come from the plan of 22 December 2026 (docs/review), and they stand here in one place.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { restoreCheck } from "./backup.mjs";
import { apiAs } from "./entrance.mjs";
import { found, mistakesInNumbers, readDecisions, readMistakes } from "./learning.mjs";
import { run } from "./shell.mjs";
import { freePorts, system } from "./system.mjs";
import { visitor } from "./visitor.mjs";

export const goals = {
  list: { says: "Open the list of batteries", most: 1000, unit: "ms", how: "20 people work at the same time, and each opens a page every 4 seconds. 95 of 100 pages are faster than this" },
  fleet: { says: "Open the fleet, the first 50 of 1,000 drones", most: 1000, unit: "ms", how: "The same" },
  battery: { says: "Open one battery", most: 1000, unit: "ms", how: "The same" },
  rush: { says: "Pages in one second, when 20 people do not wait at all", least: 5, unit: "a second", how: "The most that this computer can do, and it also plays the 20 people" },
  test: { says: "Save a test and get its result", most: 500, unit: "ms", how: "One after the other. 95 of 100 are faster than this" },
  home: { says: "Open the work queue, the first page after signing in", most: 1000, unit: "ms", how: "The same" },
  signIn: { says: "Sign in, from the first page to the last", most: 3000, unit: "ms", how: "The middle of 20" },
  weight: { says: "What a phone loads to see its first battery", most: 300, unit: "KB", how: "Page, programs, styles and the letters that every page needs, packed. Photos come on top" },
  stranger: { says: "What a phone loads to see what is behind a label", most: 100, unit: "KB", how: "The public page. No program runs on it, so none is loaded" },
  start: { says: "Start everything on this computer", most: 180, unit: "s", how: "From nothing running to the first page. The programs are built already" },
  restore: { says: "Make a backup, load it somewhere else and compare everything", most: 3600, unit: "s", how: "With all records of this fleet" },
  history: { says: "Check every record of every history", most: 600, unit: "s", how: "What the nights do in thirty parts" },
  memory: { says: "Memory of all programs together", most: 4000, unit: "MB", how: "Right after all of this" },
};
/** What the plan promises, and what no program can measure here. Honest gaps are better than silent ones. */
const open = [
  ["The same battery tested twice agrees within 2 points", "A tester and a battery"],
  ["9 of 10 technicians record a swap in less than 2 minutes, without help", "Ten technicians"],
  ["AERIS works 99.9% of a month", "A server that runs for a month"],
  ["No open serious finding in an attack by professionals", "Somebody who attacks it"],
  ["Nobody is shut out by the design (WCAG 2.2 AA), in English and Arabic", "An audit by people. An automatic test runs already"],
];

const numbersFile = "docs/learning/numbers.json";
export const readNumbers = (root) => (fs.existsSync(path.join(root, numbersFile)) ? JSON.parse(fs.readFileSync(path.join(root, numbersFile), "utf8")) : []);
/** Only numbers of the same kind of computer can be compared. */
export const thisComputer = () => `${os.cpus().length} x ${os.cpus()[0]?.model.replace(/\s+/g, " ").trim() || os.arch()}, ${Math.round(os.totalmem() / 1024 ** 3)} GB, ${os.type() === "Windows_NT" ? "Windows" : os.type()}`;

export const middle = (list, share = 0.5) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.ceil(list.length * share) - 1)];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/**
 * Lets some people do the same, each one several times, and gives back how long each time took. With `every`, a person
 * begins something new only after so many milliseconds, as people do who also read.
 */
async function atOnce(people, times, work, { every = 0 } = {}) {
  const took = [];
  await Promise.all(
    people.map(async (person, n) => {
      await wait((every * n) / people.length);
      for (let i = 0; i < times; i++) {
        const began = performance.now();
        await work(person, i);
        const time = performance.now() - began;
        took.push(time);
        if (time < every) await wait(every - time);
      }
    }),
  );
  return took;
}
export const reached = ({ most, least }, value) => (least == null ? value <= most : value >= least);
const inGoal = ({ most, least, unit }) => (least == null ? `${most} ${unit}` : `at least ${least} ${unit}`);
/** The size of an answer as it travels, packed. */
const weigh = (url, headers = {}) =>
  new Promise((resolve, reject) => {
    http
      .get(url, { headers: { "accept-encoding": "br, gzip", ...headers } }, (answer) => {
        let size = 0;
        answer.on("data", (piece) => (size += piece.length)).on("end", () => (answer.statusCode === 200 ? resolve(size) : reject(new Error(`${url} answered ${answer.statusCode}`))));
      })
      .on("error", reject);
  });

/**
 * Everything that a browser fetches for a page before somebody can read it. Letters stand only in the header of the
 * answer, not in the page. Programs are fetched only where they may run.
 */
export function fetchedFor({ text, headers }) {
  const named = [...text.matchAll(/(?:src|href)="([^"]+)"/g), ...(headers.get("link") ?? "").matchAll(/<([^>]+)>/g)].map(([, address]) => address);
  const programs = !headers.get("content-security-policy")?.includes("script-src 'none'");
  return [...new Set(named)].filter((address) => /^\/_next\/static\/.+\.(?:js|css|woff2)$/.test(address) && (programs || !address.endsWith(".js")));
}

export async function measure(root, { say = console.log } = {}) {
  const made = async () => system(root, { project: `aeris-measure-${randomBytes(3).toString("hex")}`, ports: await freePorts(), say: () => {} });
  const aeris = await made();
  const numbers = {};
  const note = (name, value) => {
    numbers[name] = Math.round(value);
    const goal = goals[name];
    say(`  ${reached(goal, numbers[name]) ? "ok    " : "MISSED"} ${goal.says.padEnd(62)} ${String(numbers[name]).padStart(5)} ${goal.unit.padEnd(8)}  goal: ${inGoal(goal)}`);
  };
  try {
    const wrong = await aeris.build();
    if (wrong) return { wrong };
    const began = Date.now();
    const trouble = await aeris.start();
    if (trouble) return { wrong: trouble };
    note("start", (Date.now() - began) / 1000);
    const filled = aeris.sql(fs.readFileSync(path.join(root, "tools/lib/large-fleet.sql"), "utf8"), { as: "postgres" });
    if (filled.code) return { wrong: `The large fleet could not be made: ${filled.err.slice(-600)}` };
    // The backend looks for to-dos when it starts, and then every hour.
    const back = await aeris.again("backend");
    if (back) return { wrong: back };
    const toDos = async () => Number(aeris.ask("SELECT count(*) FROM work_item WHERE status = 'OPEN';", { as: "postgres" })[0]);
    for (let i = 0; (await toDos()) < 500; i++) {
      if (i > 60) return { wrong: "The to-dos of the large fleet did not come" };
      await wait(500);
    }

    const people = [];
    const signedIn = [];
    const staff = aeris.own.people().filter((p) => p.username !== "hana");
    for (let i = 0; i < 20; i++) {
      const { username, password } = staff[i % staff.length];
      const browser = visitor();
      const start = performance.now();
      await browser.signIn(aeris.website, username, password, { to: "/settings/account" });
      signedIn.push(performance.now() - start);
      people.push(browser);
    }
    note("signIn", middle(signedIn));
    const batteries = aeris.ask("SELECT id FROM component_instance WHERE public_code LIKE 'LRG-%' ORDER BY public_code LIMIT 200;", { as: "postgres" });
    const look = async (browser, address) => {
      const page = await browser.go(aeris.website + address);
      if (page.status !== 200) throw new Error(`${address} answered ${page.status}`);
      return page;
    };
    const one = (person, i) => look(person, `/parts/${batteries[(people.indexOf(person) * 7 + i) % batteries.length]}`);
    // A system that has just begun has nothing in its head yet. People meet it after days, so it warms up first. The minute
    // afterwards is for the limit of requests: twenty people share five accounts here.
    await atOnce(people, 3, async (person, i) => void (await look(person, "/parts"), await look(person, "/fleet"), await one(person, i), await look(person, "/")));
    await wait(60_000);
    const calmly = { every: 4000 };
    note("list", middle(await atOnce(people, 6, (person) => look(person, "/parts"), calmly), 0.95));
    note("fleet", middle(await atOnce(people, 6, (person) => look(person, "/fleet"), calmly), 0.95));
    note("battery", middle(await atOnce(people, 6, one, calmly), 0.95));
    note("home", middle(await atOnce(people, 6, (person) => look(person, "/"), calmly), 0.95));
    const rush = Date.now();
    const pages = await atOnce(people, 4, (person, i) => (i % 2 ? look(person, "/parts") : one(person, i)));
    note("rush", pages.length / ((Date.now() - rush) / 1000));

    const sami = await apiAs(aeris, staff.find((p) => p.username === "sami"));
    const bench = (await sami("GET", "/sources")).items.find((s) => s.name === "Bench 2");
    const value = (property, amount, unit, uncertainty) => ({ property, value: String(amount), unit, ...(uncertainty ? { uncertainty: String(uncertainty) } : {}) });
    const saved = await atOnce([sami], 40, (_, i) =>
      sami("POST", `/parts/${batteries[i]}/evidence`, {
        kind: "CAPACITY_TEST",
        sourceId: bench.id,
        protocol: { code: "CAP-DEMO", version: "1.0" },
        place: "ON_BENCH",
        observedAt: new Date(Date.now() - 60_000).toISOString(),
        values: [
          value("DISCHARGE_CAPACITY", 33, "Ah", 0.4),
          value("DISCHARGE_ENERGY", 1700, "Wh"),
          value("DISCHARGE_CURRENT", 8.2, "A"),
          value("CUTOFF_VOLTAGE", 42, "V"),
          value("TEMPERATURE_START", 22, "degC"),
          value("TEMPERATURE_MAX", 31, "degC"),
          value("CYCLE_COUNT", 900, "cycles"),
        ],
      }),
    );
    note("test", middle(saved, 0.95));

    const load = async (page, browser) => {
      const cookie = browser.cookies().map((c) => `${c.name}=${c.value}`).join("; ");
      const sizes = await Promise.all([weigh(page.url, { cookie }), ...fetchedFor(page).map((address) => weigh(aeris.website + address))]);
      return sizes.reduce((a, b) => a + b, 0) / 1024;
    };
    note("weight", await load(await one(people[0], 0), people[0]));
    const [label] = aeris.ask("SELECT token FROM part_label WHERE voided_at IS NULL LIMIT 1;", { as: "postgres" });
    const stranger = visitor();
    note("stranger", await load(await look(stranger, `/p/${label}`), stranger));

    const history = Date.now();
    const broken = aeris.ask("SELECT count(*) FROM (SELECT history_slice(0, 1) AS h) x, LATERAL check_history(x.h) p;");
    if (broken[0] !== "0") return { wrong: `${broken[0]} records of the large fleet do not fit their seals` };
    note("history", (Date.now() - history) / 1000);
    const stats = run("docker", ["stats", "--no-stream", "--format", "{{.MemUsage}}", ...aeris.containers().map((c) => c.Id)]).out;
    note("memory", [...stats.matchAll(/^([\d.]+)(KiB|MiB|GiB)/gm)].reduce((sum, [, n, unit]) => sum + n * { KiB: 1 / 1024, MiB: 1, GiB: 1024 }[unit], 0));
    const restored = await restoreCheck({ aeris, copy: await made(), folder: path.join(aeris.folder, "restore-check"), say: () => {} });
    if (restored.wrong.length) return { wrong: restored.wrong.join("\n") };
    note("restore", restored.seconds);
    return { numbers };
  } finally {
    if (aeris.own) aeris.remove();
  }
}

/** What got worse than its goal, although the last measurement on the same computer had reached it. */
export function gotWorse(all, entry) {
  const last = all.findLast((e) => e.computer === entry.computer && e !== entry);
  return Object.entries(goals)
    .filter(([name, goal]) => name in entry.numbers && !reached(goal, entry.numbers[name]) && name in (last?.numbers ?? {}) && reached(goal, last.numbers[name]))
    .map(([name, goal]) => `${goal.says}: ${entry.numbers[name]} ${goal.unit}, before ${last.numbers[name]} ${goal.unit}, goal: ${inGoal(goal)}`);
}

/** Keeps a measurement for ever, and writes the page that people read. */
export function keepNumbers(root, entry) {
  const all = [...readNumbers(root), entry];
  fs.writeFileSync(path.join(root, numbersFile), `[\n${all.map((e) => `  ${JSON.stringify(e)}`).join(",\n")}\n]\n`);
  fs.writeFileSync(path.join(root, "docs/learning/numbers.md"), page(root, all));
  return all;
}

export function page(root, all) {
  const last = all.at(-1);
  const before = all.filter((e) => e.computer === last?.computer).slice(-5, -1).reverse();
  const cell = (e, name) => e.numbers[name] ?? "";
  const row = ([name, goal]) => {
    const now = last?.numbers[name];
    return `| ${goal.says} | ${now == null ? "not measured" : `**${now}** ${goal.unit}`} | ${inGoal(goal)} | ${now == null ? "" : reached(goal, now) ? "yes" : "**no**"} | ${before.map((e) => cell(e, name)).join(", ")} | ${goal.how} |`;
  };
  const mistakes = readMistakes(root);
  const { found: when, kinds } = mistakesInNumbers(mistakes);
  const late = mistakes.filter((m) => found.indexOf(m.found) >= found.indexOf("after the release")).length;
  // The last "aeris check" on this computer counted them.
  const checked = path.join(root, ".aeris/reports/last-check.json");
  const tests = fs.existsSync(checked) ? Object.values(JSON.parse(fs.readFileSync(checked, "utf8")).numbers).reduce((a, b) => a + b, 0) : 0;
  return `# How good is AERIS, in numbers

"Good" is only a word until somebody measures it. This page is written by \`aeris measure\` and never by hand. Every measurement stays in \`numbers.json\`, also the bad ones. Each version is measured before it comes out, and a version that falls behind its goal does not come out.

**Measured on ${last?.on ?? "no day yet"}**${last ? `, version ${last.version}, on ${last.computer}` : ""}. A second AERIS with 1,000 drones, 1,500 batteries and 15,000 made-up tests, about twenty times the demo.

| What | Now | Goal | Reached | Before, on the same computer | How |
| --- | --- | --- | --- | --- | --- |
${Object.entries(goals).map(row).join("\n")}

The times are those of the server. The way to the phone and the drawing of the page come on top, and a program without a browser cannot see them.

## How we work

| What | Now |
| --- | --- |
| Automatic tests | ${tests ? `${tests.toLocaleString("en-GB")}, and` : "Those that `aeris check` counts, and"} more than 200 attempts to break the rules of the database |
| Mistakes that we wrote down | ${mistakes.length}, all with a guard |
| Found only after a version was out | ${late} |
| The same mistake twice | ${mistakes.filter((m) => m.again).length} |
| Decisions with their reasons | ${readDecisions(root).length} |

When the mistakes were found: ${when.map(([name, n]) => `${name} ${n}`).join(", ")}.

What was behind them: ${kinds.map(([name, n]) => `${name} ${n}`).join(", ")}.

## What nobody has measured yet

A program cannot find these out alone. So they stay open here until somebody can say more than "we believe so".

| Goal | What is missing |
| --- | --- |
${open.map(([goal, missing]) => `| ${goal} | ${missing} |`).join("\n")}
`;
}
