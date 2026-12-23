import assert from "node:assert/strict";
import { test } from "node:test";
import { load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const facts = load("screens/correction-facts.ts");
const { text } = load("text/index.ts");
const { who, now, may, part, model, correctedTests } = sample;
const nothing = async () => ({ ok: true, value: null });

test("a test stands once, with everything that was there before it", () => {
  const chains = facts.chains(correctedTests);
  assert.deepEqual(
    chains.map(({ test: t, before }) => [t.values[0]?.value ?? t.note, before.map((b) => b.values[0].value)]),
    [
      [34, [43, 3.4]],
      ["A small dent at the lower left corner, dry", []],
      [21.4, []],
      [36.9, []],
      [39.4, []],
    ],
  );
  // The right one is not on this page of the list, so the wrong one still shows up.
  assert.equal(facts.chains(correctedTests.slice(2, 3)).length, 1);
});

test("people put their own slips right for one day, and some roles everything of the organisation", () => {
  const own = { ...correctedTests[0], person: { id: who.personId, name: who.person }, recordedAt: now };
  const may1 = (test, rights, at = now) => facts.mayCorrect(test, who, rights, at);
  const technician = ["READ", "EVIDENCE_ADD"];
  assert.equal(may1(own, technician), true);
  assert.equal(may1(own, technician, new Date(Date.parse(now) + 25 * 3_600_000).toISOString()), false);
  assert.equal(may1({ ...own, person: { id: "sami", name: "Sami" } }, technician), false);
  assert.equal(may1({ ...own, person: null }, technician), false, "a device has written it");
  assert.equal(may1({ ...own, person: null }, may), true);
  assert.equal(may1({ ...own, organisation: { id: "shop", name: "Shop" } }, may), false);
  assert.equal(may1({ ...own, source: { ...own.source, kind: "SIMULATOR" } }, may), false);
  assert.equal(may1(correctedTests[1], may), false, "it was corrected already");
  assert.equal(may1(correctedTests[4], may), false, "it was taken back");
  assert.equal(may1(own, ["READ"]), false);
});

test("the form starts with what was typed, and sends the complete test", () => {
  const stored = {
    ...correctedTests[2],
    values: [
      { property: "DISCHARGE_CAPACITY", value: 3.4, unit: "Ah", uncertainty: 0.4 },
      { property: "TEMPERATURE_START", value: 22, unit: "degC", uncertainty: 0.5 },
      { property: "CYCLE_COUNT", value: 212, unit: "cycles" },
      { property: "CYCLE_COUNTER", value: 12, unit: "cycles" },
    ],
    note: "Warm day",
  };
  const typed = facts.typedFrom(stored);
  assert.deepEqual(typed, {
    DISCHARGE_CAPACITY: "3.4",
    TEMPERATURE_START: "22",
    CYCLE_COUNT: "12",
    UNCERTAINTY: "0.4",
  });
  assert.deepEqual(facts.fieldsOf(stored, sample.protocol.body), [
    "DISCHARGE_CAPACITY",
    "UNCERTAINTY",
    "DISCHARGE_ENERGY",
    "DISCHARGE_CURRENT",
    "CUTOFF_VOLTAGE",
    "CYCLE_COUNT",
    "TEMPERATURE_START",
    "TEMPERATURE_MAX",
  ]);
  const right = facts.rightTest(
    stored,
    { ...typed, DISCHARGE_CAPACITY: "34", DISCHARGE_CURRENT: "8,2", CUTOFF_VOLTAGE: " " },
    { when: "2026-12-11T10:30", sourceId: "bench-1" },
  );
  assert.equal(right.observedAt, "2026-12-11T07:30:00.000Z");
  assert.equal(right.sourceId, "bench-1");
  assert.equal(right.note, "Warm day");
  assert.deepEqual(right.values, [
    { property: "DISCHARGE_CAPACITY", value: 34, unit: "Ah", uncertainty: 0.4 },
    { property: "TEMPERATURE_START", value: 22, unit: "degC", uncertainty: 0.5 },
    { property: "CYCLE_COUNT", value: 12, unit: "cycles" },
    { property: "DISCHARGE_CURRENT", value: 8.2, unit: "A" },
  ]);
  assert.equal(facts.rightTest(stored, typed, { when: "", sourceId: "x" }).observedAt, stored.observedAt);
});

test("the reason is guessed from what changed", () => {
  const still = { day: false, device: false };
  const guess = (was, is, moved = still) => facts.guessSlip({ A: was, B: "1" }, { A: is, B: "1" }, moved);
  assert.equal(guess("3.69", "36.9"), "point");
  assert.equal(guess("369", "36,9"), "point");
  assert.equal(guess("34000", "34"), "unit");
  assert.equal(guess("43", "34"), "typing");
  assert.equal(guess("34", "34"), "");
  assert.equal(guess("34", "34", { day: true, device: false }), "day");
  assert.equal(guess("34", "34", { day: true, device: true }), "device");
  assert.equal(facts.guessSlip({ A: "1", B: "2" }, { A: "10", B: "20" }, still), "typing");
  assert.equal(facts.reasonOf("It was another day", " see the photo "), "It was another day. see the photo");
  assert.equal(facts.reasonOf("", "Both plates were swapped"), "Both plates were swapped");
});

test("the battery page shows both values, the reason, who and when, and where a test belongs", () => {
  const { BatteryScreen } = load("screens/BatteryScreen.tsx");
  const { results, integrity } = sample;
  const props = { who, now, may, part, model, tests: correctedTests, results, integrity };
  const { html, text: said } = show(BatteryScreen, props);
  assert.match(html, /<s>43\.0 Ah<\/s>/);
  assert.match(html, /<s>3\.4 Ah<\/s>/);
  assert.match(
    said,
    /43\.0 Ah Two digits were the wrong way round\. Corrected by Sami Haddad on 12 December\./,
  );
  assert.match(said, /3\.4 Ah The decimal point was wrong\. Corrected by Sami Haddad on 12 December\./);
  assert.match(
    said,
    /It was another battery\. Taken back by Layla Mansour on 11 December\. It belongs to BAT-0143/,
  );
  assert.match(html, /\/remark\?about=[0-9a-f-]{36}/, "the test of the shop can only get a remark");
  assert.equal(html.match(/\/correct"/g).length, 3, "own tests that still count");
  const auditor = show(BatteryScreen, { ...props, may: ["READ"] }).html;
  assert.doesNotMatch(auditor, /\/correct"|\/remark/);
});

test("results of a test that was taken back leave the line over time", () => {
  const { healthPoints, valid } = load("screens/battery-facts.ts");
  assert.equal(healthPoints(sample.results).length, 4);
  assert.equal(healthPoints([{ ...sample.results[0], withdrawn: true }]).length, 0);
  assert.ok(valid(correctedTests).every((t) => !t.withdrawn && !t.correctedBy));
});

test("the forms ask for what they need and name the old test", () => {
  const { CorrectTestScreen } = load("screens/CorrectTestScreen.tsx");
  const form = show(CorrectTestScreen, {
    ...{ part, now, ratedCapacityAh: 41, protocol: sample.protocol.body },
    test: correctedTests[2],
    devices: [sample.source],
    correct: nothing,
    takeBack: nothing,
  });
  assert.match(form.text, /Test of 12 December, Sami Haddad 3\.4 Ah ± 0\.4/);
  assert.match(form.html, /value="3\.4"/);
  assert.ok(form.text.includes(text.correct.nothingLost));
  const { RemarkScreen } = load("screens/RemarkScreen.tsx");
  const remark = show(RemarkScreen, {
    ...{ now, who, part },
    about: correctedTests[5],
  });
  assert.match(remark.text, /About the test of 14 June 2026 by Al Wakra Drone Repair 36\.9 Ah/);
  assert.equal(
    facts.aboutTest("14 June 2026", "Al Wakra Drone Repair", "36.9 Ah"),
    "About the test of 14 June 2026 by Al Wakra Drone Repair (36.9 Ah):",
  );
});
