// The battery passport, the table of all parts, and the search.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frontend, load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const { text } = load("text/index.ts");
const { who, now, may, type, documents, batteryPassport: passport } = sample;
const t = text.passport;
const { PassportScreen } = load("screens/PassportScreen.tsx");
const page = (more = {}) => show(PassportScreen, { who, now, may, passport, type, documents, ...more });

test("the page knows every fact that the backend tells", () => {
  const java = (file) => fs.readFileSync(path.join(frontend, "../backend/src/main/java/aeris", file), "utf8");
  const word = (name) => name.toLowerCase().replace(/_(\w)/g, (_, letter) => letter.toUpperCase());
  const model = [...java("parts/domain/PassportFields.java").matchAll(/^ {8}([A-Z_]+)\(\s*(\d+),/gm)];
  const battery = [...java("passport/domain/BatteryFields.java").matchAll(/(\d+),\s*"(\w+)"/g)];
  const facts = [
    ...model.map(([, name, number]) => [Number(number), word(name)]),
    ...battery.map(([, number, key]) => [Number(number), key]),
  ].sort((a, b) => a[0] - b[0]);
  assert.deepEqual(
    facts.map(([number]) => number),
    Array.from({ length: 50 }, (_, i) => i + 1),
  );
  assert.deepEqual(
    passport.facts.map((f) => [f.number, f.key]),
    facts,
    "the sample is as long as the real one",
  );
  assert.deepEqual(new Set(Object.keys(t.facts)), new Set(facts.map(([, key]) => key)));
});

test("a known fact has words, and one that nobody knows has none", () => {
  const { known } = load("screens/passport-facts.ts");
  const halfKnown = [];
  for (const fact of passport.facts) {
    const some = known(fact, type, documents).length > 0;
    assert.ok(some || !fact.known, fact.key);
    if (some && !fact.known) halfKnown.push(fact.key);
  }
  assert.deepEqual(halfKnown, ["expectedLife"], "1,000 cycles, and nobody says in which test");
  // Everything that can be entered about a model has a place on this page.
  const { passportShapes } = load("screens/model-facts.ts");
  const code = fs.readFileSync(path.join(frontend, "src/screens/passport-facts.ts"), "utf8");
  for (const field of Object.keys(passportShapes))
    if (field !== "publicFields.voltageTemperatureRange") assert.ok(code.includes(`"${field}"`), field);
});

test("the passport says what is known, how, and what is missing", () => {
  const { text: says, html } = page();
  assert.match(says, /Battery passport of BAT-0142 .* 23 of 47 facts known/);
  assert.match(says, /Charge cycles 187 cycles Measured 12 Dec/);
  assert.match(says, /Charge: 63\.4 ?% Simulated 20 Dec/, "a made-up number says so on the phone too");
  assert.match(says, /lowest 42 V, nominal 51\.8 V, highest 58\.8 V/);
  assert.match(says, /the test behind it 1,000 cycles Data sheet, page 4 Not complete yet/);
  assert.match(says, /When it was made March 2025/);
  assert.match(says, /Battery class Not known yet/, "nobody has decided it");
  assert.match(html, /<a href="\/files\/[^"]+">HX-41 declaration\.pdf<\/a>/);
  assert.equal(html.match(/data-state="known"/g).length - 1, 23, "one box for each, and the key");
  assert.equal(html.match(/data-state="missing"/g).length - 1, 24);
  for (const [, number] of html.matchAll(/href="#fact-(\d+)"/g))
    assert.ok(html.includes(`id="fact-${number}"`), `box ${number} leads nowhere`);
  assert.ok(!html.includes('id="fact-22"') && !html.includes('id="fact-50"'), "not asked of this battery");
  assert.match(says, /Expected lifetime in calendar years/, "what a form misses, in words");
});

test("the passport offers only what somebody may do", () => {
  const all = page().html;
  assert.match(all, /passport\/file\?form=AAS/);
  assert.match(all, new RegExp(`href="/models/${type.id}/edit"`));
  const reader = page({ may: ["READ"] }).html;
  assert.ok(!reader.includes("passport/file") && !reader.includes("/edit"));
  assert.ok(!page({ type: { ...type, whose: "SHARED" } }).html.includes("/edit"), "a model of AERIS");
});

test("a class without a passport hears that nobody asks", () => {
  const facts = passport.facts.map((f) => ({ ...f, needed: false }));
  const { text: says, html } = page({ passport: { ...passport, facts, needed: false } });
  assert.match(says, /The EU asks for no passport .* 23 of 50 facts known/);
  assert.ok(!html.includes('id="fact-14"'), "what nobody asks for and nobody knows stays away");
});

test("all parts stand in one table, and the address says which", () => {
  const { AllPartsScreen } = load("screens/AllPartsScreen.tsx");
  const props = { who, now, list: sample.allParts };
  const { html, text: says } = show(AllPartsScreen, {
    ...props,
    filter: { where: "IN_STOCK", search: "HT" },
  });
  assert.match(html, /href="\/parts\/all\?where=IN_STOCK&amp;search=HT&amp;category=BATTERY"/);
  assert.match(html, /aria-current="true" href="\/parts\/all\?search=HT"/, "a second click takes it back");
  assert.match(html, /<input type="hidden" name="where" value="IN_STOCK"/);
  assert.match(html, /href="\/parts\/all\?where=IN_STOCK&amp;search=HT&amp;after=more"/);
  assert.match(says, /62 parts fit your search/);
  const motor = says.slice(says.indexOf("MOT-0007"));
  assert.ok(!motor.slice(0, 80).includes("Never"), "a motor is not tested, and nobody is told to");
});

test("the search leads on with the same words", () => {
  const { SearchDialog } = load("screens/Search.tsx");
  const props = { organisation: who.organisationId, onClose() {}, begin: " BAT-01 " };
  const { html, text: says } = show(SearchDialog, props);
  assert.match(html, /href="\/fleet\?search=BAT-01"/);
  assert.match(html, /href="\/parts\/all\?search=BAT-01"/);
  assert.match(says, /Type a few letters/);
  assert.match(html, /role="status"/);
});
test("whoever types the code of a battery gets the battery first, and then the drone around it", () => {
  const { inOrder } = load("screens/Search.tsx");
  const [ax01, ax02] = sample.fleet.list.items;
  const [bat] = sample.changed;
  const found = { drones: [{ ...ax01, battery: { ...ax01.battery, code: "BAT-0142" } }], parts: [bat] };
  const order = (what, words) => inOrder(what, words).map((hit) => hit.code);
  assert.deepEqual(order(found, "bat 0142"), ["BAT-0142", "AX-01"]);
  assert.ok(inOrder(found, "bat 0142")[1].more.includes("with BAT-0142"), "and says why it is there");
  assert.deepEqual(order({ drones: [ax01, ax02], parts: [bat] }, "ax-0"), ["AX-01", "AX-02", "BAT-0142"]);
});
