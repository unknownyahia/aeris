import assert from "node:assert/strict";
import { test } from "node:test";
import { load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const numbers = load("screens/number-facts.ts");
const share = load("screens/share-facts.ts");
const { text } = load("text/index.ts");
const { who, now, may, part, twicePart } = sample;
const today = "2026-12-22";
const nothing = async () => ({ ok: true, value: null });

test("only the owner and whoever has a battery in hand may say what it is", () => {
  const shop = { id: "shop", name: "Shop" };
  const own = who.organisationId;
  assert.equal(numbers.mayChange(part, own, may), true);
  assert.equal(numbers.mayChange({ ...part, holder: shop }, own, may), true);
  assert.equal(numbers.mayChange({ owner: shop, holder: part.owner }, own, may), true);
  assert.equal(numbers.mayChange({ owner: shop, holder: shop }, own, may), false);
  assert.equal(numbers.mayChange(part, own, ["READ"]), false);
});

test("a number needs a letter or a digit, in any script", () => {
  assert.deepEqual(["HT-88", "٨٨", " - ", "", "–·/"].map(numbers.isNumber), [
    true,
    true,
    false,
    false,
    false,
  ]);
});

test("facts that cannot be true are noticed before they are sent", () => {
  const wrong = (facts) => numbers.wrongFact(facts, today)?.field ?? null;
  assert.equal(wrong({ manufacturedMonth: "2025-03", firstUsedOn: "2025-03-01" }), null);
  assert.equal(wrong({ manufacturedMonth: "2026-12", firstUsedOn: today, code: "bat-7" }), null);
  assert.equal(wrong({ manufacturedMonth: "2027-01" }), "manufacturedMonth");
  assert.equal(wrong({ manufacturedMonth: "03/2025" }), "manufacturedMonth");
  assert.equal(wrong({ firstUsedOn: "2026-12-23" }), "firstUsedOn");
  assert.equal(wrong({ manufacturedMonth: "2025-03", firstUsedOn: "2025-02-28" }), "firstUsedOn");
  assert.equal(wrong({ code: "BAT 7" }), "code");
  const nobodyKnows = numbers.typedFacts("BAT-7", undefined);
  assert.equal(numbers.factsFrom(nobodyKnows), undefined);
  assert.deepEqual(numbers.factsFrom({ ...nobodyKnows, batchCode: " B-7 " }), {
    batchCode: "B-7",
    euStatus: "ORIGINAL",
  });
});

test("cycles from before the new electronics count only for tests after them", () => {
  const changes = twicePart.electronicsChanges;
  assert.equal(numbers.cyclesBefore(changes, "2026-08-24T07:59:00Z"), null);
  assert.equal(numbers.cyclesBefore(changes, "2026-08-24T08:00:00Z"), 194);
  assert.equal(numbers.cyclesBefore([], now), null);
  assert.equal(numbers.knownCycles(twicePart), 241);
  assert.equal(numbers.knownCycles({ health: null, electronicsChanges: changes }), 194);
  assert.equal(numbers.knownCycles({ health: null, electronicsChanges: [] }), null);
});

test("a permission ends with the last minute of the chosen day, and never after more than a year", () => {
  assert.deepEqual(share.days(today), { first: "2026-12-23", usual: "2027-01-21", last: "2027-12-22" });
  assert.deepEqual(
    [today, "2026-12-23", "2027-12-22", "2027-12-23", "soon"].map((day) => share.rightDay(day, today)),
    [false, true, true, false, false],
  );
  assert.deepEqual(share.grant("part", "shop", "test", "2027-01-21", " Second opinion "), {
    toOrganisationId: "shop",
    partId: "part",
    canAddEvidence: true,
    canChangeParts: false,
    purpose: "Second opinion",
    until: "2027-01-21T20:59:00.000Z",
  });
  assert.deepEqual(share.transfer("shop", "hand", "Repair"), { newHolderId: "shop", reason: "Repair" });
  assert.deepEqual(share.transfer("shop", "sell", "Sold"), { newOwnerId: "shop", reason: "Sold" });
});

test("a battery whose number is used twice says so, and leads to the other one", () => {
  const { BatteryScreen } = load("screens/BatteryScreen.tsx");
  const page = show(BatteryScreen, {
    ...{ who, now, may },
    part: twicePart,
    model: sample.model,
    tests: [],
    results: [],
    integrity: sample.integrity,
  });
  assert.match(page.text, /HT-88109 is on two batteries/);
  assert.match(page.text, /BAT-0163 carries the same number/);
  assert.match(page.text, /AERIS adds the 194 cycles from before/);
  const { NumbersScreen } = load("screens/NumbersScreen.tsx");
  const forms = { add: nothing, change: nothing, replace: nothing, save: nothing };
  const list = show(NumbersScreen, { who, now, may, part: twicePart, ...forms });
  assert.match(list.html, new RegExp(`/parts/${twicePart.identifiers[0].alsoOn[0].id}/number`));
  assert.ok(list.text.includes(text.numbers.clear));
  assert.match(list.text, /BMS-10441.*Replaced, until 24 August, New electronics/);
  // Somebody who may only look sees the same facts and no form.
  const read = show(NumbersScreen, { who, now, may: ["READ"], part: twicePart, ...forms });
  assert.ok(!read.html.includes(`<form class="s-form`));
  assert.ok(read.text.includes(text.numbers.readOnly));
  assert.match(read.text, /Halden, Norway/);
});

test("a battery that flies in somebody else's drone does not lie on the shelf", () => {
  const { BatteryScreen } = load("screens/BatteryScreen.tsx");
  const stays = [
    { state: "INSTALLED", drone: null, holder: null, from: "2026-01-09T08:00:00Z", until: null },
  ];
  const page = show(BatteryScreen, {
    ...{ who, now, may, model: null, tests: [], results: [] },
    part: { ...part, stays },
    integrity: sample.integrity,
  });
  assert.ok(page.text.includes(text.battery.otherDrone));
});

test("without a battery model, the page says what comes first", () => {
  const { AddPartScreen } = load("screens/AddPartScreen.tsx");
  const more = { check: nothing, find: nothing, save: nothing };
  assert.match(
    show(AddPartScreen, { who, now, may, models: [], ...more }).html,
    /href="\/models\/new\?then=battery"/,
  );
  const page = show(AddPartScreen, { who, now, may: ["READ", "ASSET_ADD"], models: [], ...more });
  assert.ok(page.text.includes(text.addPart.noModelAsk));
  assert.ok(!page.html.includes("/models/new"));
});

test("everything that is shared stands in one place, the open things first", () => {
  const { SharedScreen } = load("screens/SharedScreen.tsx");
  const page = show(SharedScreen, {
    ...{ who, now, may, partners: sample.partners, given: sample.given, received: sample.received },
    end: nothing,
    renew: nothing,
  });
  assert.match(page.text, /7K3M9-QX2TB/);
  assert.match(page.text, /WX-2/);
  assert.equal(page.text.split(text.shareIt.withdraw).length - 1, 2, "one button for each open permission");
  assert.ok(!page.text.includes(text.shared.renew), "only the owner makes a new code");
  assert.match(page.text, /ended on 20 June/);
  const { ShareScreen } = load("screens/ShareScreen.tsx");
  const other = { ...part, owner: { id: "other", name: "Al Khor Farms" } };
  const forms = { find: nothing, give: nothing, move: nothing, end: nothing };
  const refused = show(ShareScreen, {
    who,
    now,
    part: other,
    partners: sample.partners,
    grants: [],
    ...forms,
  });
  assert.ok(refused.text.includes(text.shareIt.notYours));
});
