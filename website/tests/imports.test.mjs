// Many tests from one file: what the pages promise before anything is saved, and what they show afterwards.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frontend, load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const { text: words } = load("text/index.ts");
const { who, now, may, part, model } = sample;
const screen = (name) => load(`screens/${name}.tsx`)[name];
const nothing = async () => ({ ok: true, value: undefined });
const rights = (...all) => ["READ", ...all];

const file = (more = {}) =>
  show(screen("ImportScreen"), {
    ...{ who, now, may, load: sample.load, calibratedUntil: "2027-04-30", models: [sample.type] },
    ...{ confirm: nothing, takeBack: nothing, register: nothing },
    ...more,
  });
const form = (more = {}) =>
  show(screen("LoadScreen"), {
    ...{ who, now, may, start: nothing, protocols: sample.protocols, zones: ["Asia/Qatar", "UTC"] },
    devices: sample.sources.filter((s) => s.active && s.kind === "BENCH_TESTER"),
    files: { items: sample.files, next: null },
    ...more,
  });

test("before anything is saved, a file shows its rows, the reason of a refused one, and the way to add the rest", () => {
  const { text, html } = file();
  assert.ok(text.includes("Eight new tests in this file") && text.includes("Nothing is saved yet."));
  assert.ok(text.includes("Add 8 tests") && text.includes("how healthy eight batteries are"));
  assert.ok(text.includes("Did you mean 25.3 Ah?"), "a refused row says what could have been meant");
  assert.ok(text.includes("Is it the same battery?"), "a strange value comes in, and somebody looks at it");
  assert.ok(text.includes("Bench 2, calibrated until 30 April 2027"));
  assert.ok(text.includes("operator") && text.includes("does not know these columns"));
  assert.match(html, new RegExp(`href="/parts/import/${sample.load.id}\\?show=REFUSED"`));
  assert.ok(file({ calibratedUntil: "2026-12-21" }).text.includes("Bench 2, no valid calibration"));
});
test("a long file is read in pages, and a kind of row keeps its page", () => {
  const { html } = file({ load: { ...sample.load, next: "a+b" }, show: "REFUSED", later: true });
  assert.ok(html.includes(`href="/parts/import/${sample.load.id}?show=REFUSED&amp;after=a%2Bb"`));
  assert.ok(html.includes(`href="/parts/import/${sample.load.id}?show=REFUSED"`), "back to the first rows");
});
test("a battery that looks like another one is never registered by itself", () => {
  const { html, text } = file();
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 3);
  assert.equal((html.match(/type="checkbox" checked/g) ?? []).length, 2);
  assert.ok(text.includes("Register two batteries") && text.includes("Nearly the same as BAT-0116"));
  // A technician adds tests, and somebody else says which batteries exist.
  const technician = file({ may: rights("EVIDENCE_ADD") });
  assert.ok(!technician.html.includes('type="checkbox"') && technician.text.includes("A fleet manager can"));
});
test("a list of batteries needs no tester, and has nothing to add", () => {
  const { text } = file({ load: sample.batteryList });
  assert.ok(text.includes("39 unknown batteries in this list") && text.includes("And 27 more"));
  assert.ok(!text.includes("Ready to add") && !text.includes("Tested") && !text.includes("Clock"));
});
test("whoever added a file takes it back for a day, and whoever corrects tests takes back every file", () => {
  const done = { load: sample.loadedFile, who: { ...who, personId: sample.loadedFile.finishedBy.id } };
  const offered = (more) => file(more).text.includes("Was it the wrong file?");
  const later = "2026-12-24T09:00:00Z";
  assert.ok(offered({ ...done, may: rights("EVIDENCE_ADD") }), "the own file, on the same day");
  assert.ok(
    !offered({ ...done, may: rights("EVIDENCE_ADD"), now: later }),
    "a day later others decide on it",
  );
  assert.ok(!offered({ load: sample.loadedFile, may: rights("EVIDENCE_ADD") }), "it is not the own file");
  assert.ok(offered({ load: sample.loadedFile, may: rights("EVIDENCE_CORRECT"), now: later }));
  assert.ok(!offered({}), "nothing was saved yet, so there is nothing to take back");
});
test("a file that was taken back says who did it and why, and which tests stay", () => {
  const { text } = file({ load: sample.fileTakenBack });
  assert.ok(text.includes("This file was taken back") && text.includes("“Wrong device”"));
  assert.ok(text.includes("One test of it stays, because somebody had judged it before"));
  assert.ok(text.includes("added, and taken back") && !text.includes("Was it the wrong file?"));
});

test("the form asks for the device, and somebody who only reads sees the files alone", () => {
  const { text } = form();
  for (const said of [
    "Which device made these tests?",
    "How exact is the device?",
    "Whose clock does the device show?",
  ])
    assert.ok(text.includes(said), said);
  assert.ok(!text.includes("Which one is right?"), "a question comes only when the file leaves it open");
  assert.ok(text.includes("bench-1-november.csv") && text.includes("52 tests added"));
  assert.ok(text.includes("Take a table to try"), "in a demo, with results for its batteries");
  assert.ok(form({ who: { ...who, sample: false } }).text.includes("Take an empty table"));
  const reader = form({ may: rights() });
  assert.ok(!reader.text.includes("Show what is in it") && reader.text.includes("bench-1-november.csv"));
});
test("without a battery tester, a list of batteries can still come in", () => {
  const { text, html } = form({ devices: [], files: { items: [], next: null } });
  assert.ok(text.includes("There is no battery tester yet") && text.includes("Show what is in it"));
  assert.ok(html.includes('href="/settings/devices"') && !text.includes("How exact is the device?"));
  assert.ok(!form({ devices: [], may: rights("EVIDENCE_ADD") }).html.includes('href="/settings/devices"'));
});
test("the page and the sample file name the columns that the backend reads", () => {
  const java = fs.readFileSync(
    path.join(frontend, "../backend/src/main/java/aeris/evidence/domain/BenchCsv.java"),
    "utf8",
  );
  const known = java.match(/sep=,\n\s*(battery,.*)\n/)[1].split(",");
  const shown = [...words.load.sheet[0], ...words.load.columns.flatMap(([names]) => names.split(", "))];
  assert.deepEqual([...shown].sort(), [...known].sort());
  const samples = path.join(frontend, "../backend/src/main/resources/db/demo/results-of-bench-1.csv");
  const [head] = fs.readFileSync(samples, "utf8").split("\n");
  assert.deepEqual(
    head.split(",").filter((name) => !known.includes(name)),
    ["operator"],
    "one column that AERIS leaves out, so the demo shows how it says so",
  );
});

test("a test says from which row of which file it came", () => {
  const { html } = show(screen("BatteryScreen"), {
    ...{ who, now, may, part, model, tests: sample.tests, results: [], integrity: sample.integrity },
  });
  const from = sample.tests.find((t) => t.fromFile).fromFile;
  const row = `/parts/import/${from.importId}?row=${from.row}#row-${from.row}`;
  assert.ok(html.includes(`href="${row}"`) && html.includes(`title="${from.fileName}, row ${from.row}"`));
  // There it is marked, for the eyes and for a screen reader.
  const there = file({ load: sample.loadedFile, mark: 7, later: true }).html;
  assert.deepEqual(there.match(/<tr[^>]*aria-current="true"[^>]*>/g), [
    '<tr id="row-7" aria-current="true">',
  ]);
});
test("the file of a test counts as a table that is kept, and not as a report of the device", () => {
  const { Findings } = load("screens/HowSure.tsx");
  const fromFile = { importId: sample.load.id, fileName: "bench-2-december.csv", row: 1204 };
  const { html, text } = show(Findings, {
    ...{ part, now, organisationId: who.organisationId },
    tests: [{ ...sample.tests[0], id: sample.id(1), fromFile }],
    findings: [{ code: "FROM_FILE", says: "FOR", evidenceId: sample.id(1), text: fromFile.fileName }],
  });
  assert.ok(text.includes(words.sure.table) && text.includes("bench-2-december.csv, row 1,204"));
  assert.ok(html.includes(`href="/parts/import/${sample.load.id}?row=1204#row-1204"`));
  assert.ok(!text.includes(words.sure.file));
});
test("a file that was taken back is named in the reports, and not hidden in their numbers", () => {
  const numbers = sample.yearInNumbers;
  const reports = (files) =>
    show(screen("ReportsScreen"), {
      ...{ who, now, may, decisions: sample.decisions, lessons: [] },
      numbers: { ...numbers, tests: { ...numbers.tests, files } },
    }).text;
  assert.ok(reports(1).includes("One file was taken back as a whole. Its tests are not counted here."));
  assert.ok(!reports(0).includes("taken back as a whole"));
});
test("whoever has a drawer full of batteries finds the way to a list", () => {
  const props = { who, now, may, models: sample.types, check: nothing, find: nothing, save: nothing };
  assert.match(
    show(screen("AddPartScreen"), props).html,
    /href="\/parts\/import"[^>]*>.*Load a list instead/s,
  );
  assert.ok(!show(screen("AddPartScreen"), { ...props, may: rights("ASSET_ADD") }).text.includes("a list"));
});
