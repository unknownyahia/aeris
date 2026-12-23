import assert from "node:assert/strict";
import { test } from "node:test";
import { load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const rules = load("screens/model-facts.ts");
const { text } = load("text/index.ts");
const { who, now, may, type, types } = sample;
const today = "2026-12-22";
const nothing = async () => ({ ok: true, value: null });

/** A form with 52 V, 41 Ah and 14.7 kg from one data sheet. */
function typed(values = {}, more = {}) {
  const all = { nominalVoltageV: "52", ratedCapacityAh: "41", massKg: "14.7", ...values };
  const entries = Object.fromEntries(
    Object.entries(all)
      .filter(([, value]) => value != null)
      .map(([field, value]) => [
        field,
        { rows: [{ value }], words: `as written: ${value}`, doc: 1, page: "2" },
      ]),
  );
  return {
    maker: "DJI",
    code: "DB2160",
    makerPartNumber: "",
    euBatteryClass: "UNKNOWN",
    docs: [{ id: 1, name: "Specs", url: "https://www.dji.com/flycart-100/specs", readOn: today }],
    entries,
    ...more,
  };
}
const says = (form) => rules.slips(form, today).map((s) => [s.field, s.says]);

test("numbers are read the way data sheets write them", () => {
  const read = rules.numberTyped;
  assert.deepEqual(
    ["41", " 14.7 ", "14,7", "2,132", "1,234,567.5", "41 000", "-20", "−20", "0,250", ".5"].map(read),
    [41, 14.7, 14.7, 2132, 1234567.5, 41000, -20, -20, 0.25, 0.5],
  );
  assert.deepEqual(["", undefined, "about 40", "14.7 kg", "1.2.3"].map(read), [null, null, null, null, null]);
});

test("milliampere-hours are noticed while somebody types, and one press puts them right", () => {
  for (const form of [
    typed({ ratedCapacityAh: "41,000", ratedEnergyWh: "2,132" }),
    typed({ ratedCapacityAh: "41000", massKg: null }),
    typed({ nominalVoltageV: "7.4", ratedCapacityAh: "1500", massKg: "0.1" }),
  ]) {
    const [slip] = rules.slips(form, today);
    assert.equal(slip.field, "ratedCapacityAh");
    assert.match(slip.says, /looks like milliampere-hours \(mAh\)\. In ampere-hours it is (41|1\.5)\./);
    form.entries[slip.use.field].rows = [{ value: slip.use.value }];
    assert.deepEqual(rules.slips(form, today), []);
  }
});

test("the other slips of a data sheet have a sentence each", () => {
  assert.deepEqual(says(typed()), []);
  assert.match(
    says(typed({ ratedEnergyWh: "2.132" }))[0][1],
    /kilowatt-hours \(kWh\)\. In watt-hours it is 2,132/,
  );
  assert.match(says(typed({ massKg: "14700" }))[0][1], /grams\. In kilograms it is 14\.7/);
  assert.match(
    says(typed({ ratedEnergyWh: "3000" }))[0][1],
    /52 V times 41 Ah is 2,132 Wh, and 3,000 Wh does not fit/,
  );
  assert.match(says(typed({ minimumVoltageV: "60" }))[0][1], /below 52 V/);
  assert.match(says(typed({ maximumVoltageV: "42" }))[0][1], /above 52 V/);
  assert.match(says(typed({ cellsInSeries: "6" }))[0][1], /each cell would have 8\.7 V/);
  assert.equal(says(typed({ cellsInSeries: "14.5" }))[0][1], text.model.slips.whole);
  assert.equal(says(typed({ massKg: "heavy" }))[0][1], text.model.slips.number);
});

test("the type plate is a source without an address, and stays one when the form opens again", () => {
  const form = typed({}, { docs: [{ id: 1, name: "Type plate", url: " ", readOn: today }] });
  assert.deepEqual(says(form), []);
  const sent = rules.modelFrom(form);
  assert.ok(sent.battery.sources.every((s) => s.document.startsWith("Type plate") && !("url" in s)));
  const again = rules.typedFrom({ ...type, battery: { ...type.battery, ...sent.battery } }, today);
  assert.deepEqual([again.docs.length, again.docs[0].name, again.docs[0].url], [1, "Type plate", ""]);
  const { ModelScreen } = load("screens/ModelScreen.tsx");
  const plated = { ...type, battery: { ...type.battery, ...sent.battery } };
  const { html } = show(ModelScreen, { who, now, may, type: plated, documents: [] });
  assert.ok(html.includes("Type plate") && !/<a[^>]*target="_blank"[^>]*>Type plate/.test(html));
});

test("a value without its words, or a document with half an address, is not saved", () => {
  const form = typed();
  form.entries.massKg.words = " ";
  form.docs[0].url = "www.dji.com";
  assert.deepEqual(says(form), [
    ["docs.0.url", text.model.slips.docUrl],
    ["massKg", text.model.slips.words],
  ]);
  assert.deepEqual(says(typed({ nominalVoltageV: null })), [["nominalVoltageV", text.model.slips.needed]]);
  const script = typed({}, { docs: [{ id: 1, name: "Specs", url: "javascript:alert(1)", readOn: today }] });
  assert.equal(says(script)[0][0], "docs.0.url");
  const tomorrow = typed({}, { docs: [{ ...typed().docs[0], readOn: "2026-12-23" }] });
  assert.deepEqual(says(tomorrow), [["docs.0.readOn", text.model.slips.future]]);
  // A second document that nothing stands in may stay empty.
  const spare = { id: 2, name: "", url: "", readOn: today };
  assert.deepEqual(says(typed({}, { docs: [...typed().docs, spare] })), []);
});

test("the form sends exactly what the API asks for", () => {
  const form = typed({ expectedCycles: "1,500" });
  form.entries["publicFields.storageTemperature"] = {
    rows: [{ minimumC: "-20", maximumC: "40", referenceTest: "" }],
    words: "-20 to 40 °C",
    doc: 1,
    page: "",
  };
  form.entries["publicFields.criticalRawMaterials"] = {
    rows: [{ value: "Cobalt, Lithium,  Nickel" }],
    words: "Contains cobalt",
    doc: 1,
    page: "7",
  };
  form.entries["publicFields.markings"] = {
    rows: [{ value: "SEPARATE_COLLECTION" }],
    words: "Symbol on the case",
    doc: 1,
    page: "",
  };
  const sent = rules.modelFrom(form);
  assert.equal(sent.name, "DJI DB2160");
  assert.ok(!("makerPartNumber" in sent), "an empty field is left out");
  const { sources, ...facts } = sent.battery;
  assert.deepEqual(facts, {
    euBatteryClass: "UNKNOWN",
    ratedCapacityAh: 41,
    nominalVoltageV: 52,
    massKg: 14.7,
    expectedCycles: 1500,
    publicFields: {
      storageTemperature: { minimumC: -20, maximumC: 40 },
      criticalRawMaterials: ["Cobalt", "Lithium", "Nickel"],
      markings: ["SEPARATE_COLLECTION"],
    },
  });
  assert.equal(sources.length, 7);
  assert.deepEqual(sources[0], {
    field: "ratedCapacityAh",
    document: "Specs, page 2",
    statedAs: "as written: 41",
    url: "https://www.dji.com/flycart-100/specs",
    readOn: today,
  });
  // The backend answers with the place of a source. The form finds the document or the value behind it.
  assert.equal(rules.placeOf("battery.sources.0.readOn", form), "docs.0.readOn");
  assert.equal(rules.placeOf("battery.sources[4].field", form), "publicFields.storageTemperature");
  assert.equal(
    rules.placeOf("battery.publicFields.storageTemperature.minimumC", form),
    "publicFields.storageTemperature",
  );
  assert.equal(rules.placeOf("battery.massKg", form), "massKg");
  assert.equal(rules.placeOf("code", form), "code");
});

test("opening and saving a model without a change sends the same model", () => {
  const form = rules.typedFrom(type, today);
  assert.deepEqual(rules.slips(form, today), []);
  assert.equal(form.docs.length, 4, "a document that several values share stands there once");
  const { battery } = rules.modelFrom(form);
  const { euFields, changes, sources, ...facts } = type.battery;
  assert.ok(euFields && changes);
  assert.deepEqual(facts, Object.fromEntries(Object.entries(battery).filter(([key]) => key !== "sources")));
  const sorted = (list) => [...list].sort((a, b) => a.field.localeCompare(b.field));
  assert.deepEqual(sorted(battery.sources), sorted(sources));
});

test("every value of a model has a name and can be read as words", () => {
  const { battery } = type;
  for (const field of Object.keys({ ...rules.numbers, ...rules.passportShapes })) {
    const name = text.model.fields[field]?.[0] ?? text.model.inputs[field]?.name;
    assert.ok(name, `${field} has no name`);
    const shape = rules.passportShapes[field];
    for (const part of Object.keys(shape?.parts ?? {}))
      assert.ok(text.model.inputs[field].parts[part], `${field}.${part} has no name`);
    if (rules.valueIn(battery, field) != null)
      assert.doesNotMatch(rules.said(battery, field), /undefined|\[object|null|NaN/);
  }
  const said = (publicFields, field) => rules.said({ ...battery, publicFields }, `publicFields.${field}`);
  assert.equal(
    said({ recycledContent: { cobaltPercent: 16, nickelPercent: 6.5 } }, "recycledContent"),
    "Cobalt: 16%, Nickel: 6.5%",
  );
  assert.equal(
    said(
      {
        materialComposition: [
          { name: "Nickel", casNumber: "7440-02-0", sharePercent: 60 },
          { name: "Graphite" },
        ],
      },
      "materialComposition",
    ),
    "Nickel, 7440-02-0, 60%; Graphite",
  );
  assert.equal(
    said({ storageTemperature: { minimumC: -20, maximumC: 40 } }, "storageTemperature"),
    "-20 to 40 °C",
  );
  assert.equal(
    rules.said(battery, "restrictedFields.dismantling"),
    "Torx T20 with a plastic handle, Number of cells: 28",
  );
});

test("the names of missing fields are those of the backend", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { frontend } = await import("./load.mjs");
  const java = fs.readFileSync(
    path.join(frontend, "../backend/src/main/java/aeris/parts/domain/PassportFields.java"),
    "utf8",
  );
  const words = [...java.matchAll(/^ {8}([A-Z_]+)\(\s*\d+,/gm)].map(([, name]) =>
    name.toLowerCase().replace(/_(\w)/g, (_, letter) => letter.toUpperCase()),
  );
  assert.equal(words.length, 32);
  assert.deepEqual([...words].sort(), Object.keys(text.model.euFields).sort());
});

test("a model shows the words of the maker, what is missing, and what it said before", () => {
  const { ModelScreen } = load("screens/ModelScreen.tsx");
  const page = show(ModelScreen, { who, now, may, type, documents: [] });
  for (const part of [
    "38 batteries are of this model",
    "“41 Ah at 0.2C and 23 °C”",
    "Data sheet, page 2",
    "read on 1 December",
    "Halden Cells GmbH",
    "Not yet: 12 of 31 fields are filled.",
    "Next: battery class, hazardous substances, what puts out a fire",
    "18 November, by Layla Haddad",
    "Rated capacity: 40 Ah before",
    "Warranty: added",
    "Battery class is open",
  ])
    assert.ok(page.text.includes(part), `"${part}" is missing`);
  assert.match(page.html, /href="https:\/\/halden\.example\/hx-41\.pdf" rel="noreferrer" target="_blank"/);
  assert.match(page.html, new RegExp(`/models/${type.id}/edit`));
  const guest = show(ModelScreen, { who, now, may: ["READ"], type, documents: [] });
  assert.doesNotMatch(guest.html, /\/edit|\/models\/new/);
});

test("a model of the shared list can be copied and not changed", () => {
  const { ModelScreen } = load("screens/ModelScreen.tsx");
  const shared = types.find((x) => x.whose === "SHARED");
  const page = show(ModelScreen, { who, now, may, type: shared, documents: [] });
  assert.match(page.html, new RegExp(`/models/new\\?from=${shared.id}`));
  assert.doesNotMatch(page.html, /\/edit/);
  assert.ok(page.text.includes("This model comes with AERIS"));
  const empty = show(ModelScreen, { who, now, may, type: types.find((x) => !x.battery), documents: [] });
  assert.ok(empty.text.includes("Nobody has entered the facts of this battery yet"));
});

test("the list shows every model as its plate and never invents a value", () => {
  const { ModelsScreen } = load("screens/ModelsScreen.tsx");
  const { droneModels: drones } = sample;
  const page = show(ModelsScreen, { who, may, types, next: null, drones });
  assert.equal(page.html.match(/class="s-model"/g).length, types.length);
  assert.ok(page.text.includes("EU passport: 12 of 31 fields"));
  assert.ok(page.text.includes("Needs no EU passport"));
  assert.equal(page.text.match(/Not stated/g).length, 6, "two values of one model and four of another");
  const none = show(ModelsScreen, { who, may, types: [], next: null, drones: [] });
  assert.ok(none.text.includes("No battery model yet") && none.text.includes("Then you can add drones"));
  assert.ok(page.text.includes("Tarn Sprayer 30 2 drones 2 batteries, 6 motors"));
  const links = (html) => (html.match(/href="\/drones\/models\/[^n]/g) ?? []).length;
  assert.equal(links(page.html), 2, "nobody changes a model that comes with AERIS");
  assert.equal(links(show(ModelsScreen, { who, may: ["READ"], types, next: null, drones }).html), 0);
});

test("the form starts with what is there, and says how much is missing", () => {
  const { ModelFormScreen } = load("screens/ModelFormScreen.tsx");
  const change = show(ModelFormScreen, { who, now, from: type, save: nothing });
  assert.ok(change.text.includes("Change Halden HX-41"));
  assert.ok(change.text.includes("51.8 V times 41 Ah is 2,124 Wh. The maker says 2,124 Wh."));
  assert.ok(change.text.includes("Every value has its source."));
  const copy = show(ModelFormScreen, { who, now, from: types[2], copy: true, save: nothing });
  assert.ok(copy.text.includes("A new battery model"));
  assert.match(copy.html, /value="OX-90"/);
  const empty = show(ModelFormScreen, { who, now, from: null, save: nothing });
  assert.match(empty.text, /\w+ things are missing or wrong/);
  assert.doesNotMatch(empty.html, /aria-invalid/, "nothing is red before somebody tried to save");
});
