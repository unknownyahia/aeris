// The fleet, a new drone, many at once, and what changes about a drone.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frontend, load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const { who, now, may, fleet, droneModels: models } = sample;
const screen = (name) => load(`screens/${name}.tsx`)[name];
const nothing = async () => ({ ok: true, value: null });
const links = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));

// The fleet

const [north, south] = fleet.fleets;
const list = (more = {}) => show(screen("FleetScreen"), { who, now, may, ...fleet, filter: {}, ...more });
test("the title counts all drones, and not only the ones of this page", () => {
  const long = list(sample.longFleet);
  assert.ok(list().text.includes("Twelve drones, three with work to do"));
  assert.ok(long.text.includes("1,043 drones, 144 with work to do"), "twelve of them stand on this page");
  assert.ok(list({ list: { ...fleet.list, withWork: 0 } }).text.includes("Twelve drones, nothing to do"));
});
test("the address holds every filter, and each one can be taken away again", () => {
  const all = links(list().html);
  for (const address of [`/fleet?fleet=${north.id}`, "/fleet?health=WEAK", "/fleet?todo=yes"])
    assert.ok(all.includes(address), address);
  const { html } = list({ filter: { fleet: south.id, health: "WEAK", todo: "yes", search: "AX" } });
  const some = links(html);
  assert.ok(some.includes(`/fleet?health=WEAK&todo=yes&search=AX`), "without the fleet");
  assert.ok(some.includes(`/fleet?fleet=${south.id}&todo=yes&search=AX`), "without the health");
  assert.ok(some.includes(`/fleet?fleet=${south.id}&health=WEAK&search=AX`), "without the work");
  assert.ok(some.includes(`/fleet?fleet=${north.id}&health=WEAK&todo=yes&search=AX`), "another fleet");
  assert.ok(some.includes("/fleet"), "everything again");
  assert.equal(html.match(/aria-current="true"/g).length, 3, "the three that are chosen");
  // The search is a form. It keeps what the address says.
  const [search] = html.match(/<form[^>]*role="search".*?<\/form>/);
  for (const [name, value] of Object.entries({ fleet: south.id, health: "WEAK", todo: "yes" }))
    assert.ok(search.includes(`name="${name}" value="${value}"`), name);
  assert.match(search, /name="search"[^>]*value="AX"/);
});
test("the next page keeps the filters, and leads back to the first one", () => {
  const { html, text } = list({ ...sample.longFleet, filter: { search: "AX" }, later: true });
  assert.ok(links(html).includes("/fleet?search=AX&after=more") && links(html).includes("/fleet?search=AX"));
  assert.ok(text.includes("The next drones") && text.includes("Back to the first ones"));
  assert.ok(!list().text.includes("The next drones"));
});
test("many fleets become a list to choose from, and an empty one is left out", () => {
  const long = list({ ...sample.longFleet, filter: { health: "WEAK" } });
  const [, choose] = long.html.match(/<form[^>]*s-choose-fleet[^>]*>(.*?)<\/form>/);
  assert.equal(choose.match(/<option/g).length, 12);
  assert.ok(choose.includes('name="health" value="WEAK"') && !/fleet=/.test(links(long.html).join()));
  const empty = list({ fleets: [...fleet.fleets, { id: "9", code: "NEW", name: "Empty farm", drones: 0 }] });
  assert.ok(!empty.text.includes("Empty farm"));
});
test("a line says what is missing, how many batteries there are, and that a drone is out of use", () => {
  const { text } = list(sample.longFleet);
  assert.match(text, /AX-02 Out of use North farm No battery/);
  assert.match(text, /BAT-0098 56% Weak and 3 more/);
});
test("a to-do leads to its form, or to the battery for somebody who may not solve it", () => {
  const forms = links(list().html).filter((l) => /\/(test|decide)$/.test(l));
  assert.equal(forms.length, 3);
  const auditor = list({ may: ["READ", "EXPORT"] });
  assert.ok(!links(auditor.html).some((l) => /\/(test|decide|new|load)$/.test(l)));
  assert.ok(auditor.text.includes("Decision needed") && auditor.text.includes("Test due"));
});
test("nobody has a drone yet is something else than nobody fits", () => {
  const none = {
    ...fleet.list,
    items: [],
    counts: { all: 0, good: 0, worn: 0, weak: 0, none: 0 },
    withWork: 0,
  };
  const first = list({ list: none, fleets: [] });
  assert.ok(first.text.includes("No drones yet") && links(first.html).includes("/drones/load"));
  assert.ok(!first.html.includes('role="search"'), "there is nothing to search");
  assert.ok(!links(list({ list: none, may: ["READ"] }).html).includes("/drones/new"));
  const filtered = list({ list: none, filter: { search: "ZZ" } });
  assert.ok(filtered.text.includes("No drone fits this") && filtered.html.includes('role="search"'));
  const weak = list({ list: { ...fleet.list, items: [] }, filter: { health: "WEAK" } });
  assert.ok(weak.text.includes("No drone fits this"));
});

// Codes, and lists from Excel

const facts = load("screens/drone-facts.ts");
test("a code is tidied, and the next one of the row comes by itself", () => {
  assert.equal(facts.tidyCode("ax 13"), "AX-13");
  assert.deepEqual(
    ["AX-12", "AX-09", "AX-99", "AX-1", "7", "SPRAYER", "", "AX-0999", "AX-12B"].map(facts.nextCode),
    ["AX-13", "AX-10", "AX-100", "AX-2", "8", "", "", "AX-1000", ""],
  );
  assert.equal(facts.wrongCode("ax 13"), null);
  assert.match(facts.wrongCode(" "), /Type a code/);
  for (const bad of ["AX/13", "-AX", "Ä1", "A".repeat(65)]) assert.match(facts.wrongCode(bad), /Use letters/);
});
const read = (typed) => facts.rowsIn(typed).rows.map((r) => [r.line, r.code, r.number]);
const two = [
  [1, "AX-13", "4T7 113"],
  [2, "AX-14", "4T7 114"],
];
test("a list is understood whatever stands between its columns", () => {
  assert.deepEqual(read("AX-13\t4T7 113\nAX-14\t4T7 114"), two, "from Excel");
  assert.deepEqual(read('"AX-13";"4T7 113"\r\n"AX-14";"4T7 114"\r\n'), two, "from a file");
  assert.deepEqual(read("ax-13, 4T7 113\nax-14, 4T7 114"), two, "with commas");
  assert.deepEqual(read("AX-13 4T7 113\nAX-14   4T7 114"), two, "typed by hand");
  assert.deepEqual(read(" \n\n"), []);
  assert.deepEqual(read("AX-13\t4T7 113\n\t\n\nAX-14\t4T7 114").at(-1), [4, "AX-14", "4T7 114"]);
});
test("with a line of headings, the two columns are found wherever they stand", () => {
  const heads = (typed) => facts.rowsIn(typed);
  const table =
    "No\tDrone name\tModel\tSerial no.\n1\tAX-13\tAX heavy lift\t4T7 113\n2\tAX-14\tAX heavy lift\t4T7 114";
  assert.ok(heads(table).heading);
  assert.deepEqual(read(table), [
    [2, "AX-13", "4T7 113"],
    [3, "AX-14", "4T7 114"],
  ]);
  assert.deepEqual(read("S/N;Code\n4T7 113;AX-13"), [[2, "AX-13", "4T7 113"]], "the other way round");
  assert.ok(!heads("ALPHA\tBRAVO\nCHARLIE\tDELTA").heading, "codes without a digit are no headings");
  assert.ok(!heads("DRONE-1\tSERIAL-1").heading);
});
test("every line says what is wrong with it", () => {
  const says = (typed) =>
    facts.mistakesIn(facts.rowsIn(typed).rows).map((m) => `${m.line} ${m.field}: ${m.says}`);
  assert.deepEqual(says("AX-13\tN 1\nAX-14\tN 2"), []);
  assert.deepEqual(says("AX-13\tN 1\nax-13\tN 2\nAX-15\tn-1\n\tN 4\nAX-16\t\nA/B\tN 5"), [
    "2 code: Line 1 has the same.",
    "3 number: Line 1 has the same.",
    "4 code: The code is missing.",
    "5 number: The serial number is missing.",
    "6 code: Use letters, digits, dots and dashes, for example AX-13.",
  ]);
  assert.match(says("1\tAX-13\tN 1")[0], /^1 code: This line has 3 columns/);
  assert.deepEqual(facts.rowOf("drones.1.serialNumber", facts.rowsIn("\nA-1\t1\n\nA-2\t2").rows), {
    ...{ line: 4, field: "number" },
  });
  assert.equal(facts.rowOf("fleetId", []), null);
});
test("the browser knows the same limits as the backend", () => {
  const api = fs.readFileSync(path.join(frontend, "../docs/api/openapi.yaml"), "utf8");
  const many = api.slice(api.indexOf("\n  /drones/many:"), api.indexOf("\n  /drones/{droneId}:"));
  assert.equal(facts.most, Number(many.match(/maxItems: (\d+)/)[1]));
  const model = api.slice(api.indexOf("\n    NewDroneModel:"));
  const range = (name) => {
    const text = model.slice(model.indexOf(`\n        ${name}:`));
    return [text.match(/minimum: (\d+)/)[1], text.match(/maximum: (\d+)/)[1]].map(Number);
  };
  const { howMany } = facts;
  assert.deepEqual([howMany.batteries, howMany.motors], [range("batteries"), range("motors")]);
});

// How a drone looks from above

const { around } = load("twin/shape.ts");
const { DroneDrawing } = load("screens/DroneDrawing.tsx");
test("any number of motors fits into the picture, and no propeller touches the next one", () => {
  for (let count = 1; count <= 16; count++) {
    const { reach, spots } = around(count);
    assert.equal(spots.length, count);
    assert.ok(reach >= 24, `${count} motors are too small to see`);
    for (const [i, [x, y]] of spots.entries()) {
      assert.ok(
        x - reach >= 0 && x + reach <= 600 && y - reach >= 0 && y + reach <= 500,
        `${count}: cut off`,
      );
      for (const [otherX, otherY] of spots.slice(i + 1))
        assert.ok(Math.hypot(x - otherX, y - otherY) > 2 * reach, `${count} motors touch each other`);
    }
  }
});
test("the picture says in words what it shows", () => {
  const drawn = (props) => show(DroneDrawing, props);
  const says = (props) => drawn(props).html.match(/aria-label="([^"]+)"/)[1];
  const mixed = [{ left: 55.6 }, { left: null }, null, { left: 83, simulated: true }];
  assert.equal(
    says({ code: "SP-02", motors: 6, batteries: mixed }),
    "Drone SP-02 from above, with six motors. Battery 1: 56% left, weak. Battery 2: Not tested. Battery 3: none in it. Battery 4: 83% left, good, simulated",
  );
  assert.equal(says({ motors: 0, batteries: [null] }), "A drone from above, with one battery");
  const { text } = drawn({ code: "SP-02", motors: 6, batteries: mixed });
  assert.equal(text, "56% ? 83% simulated", "an empty place has no question mark");
  assert.equal(drawn({ motors: 8, batteries: Array(8).fill(null) }).text, "");
});

// One drone

const about = (drone, rights = may) =>
  show(screen("DroneScreen"), { who, now, may: rights, drone, history: [], integrity: sample.integrity });
test("a drone with two batteries leaves open which one is swapped", () => {
  const { html, text } = about(sample.sprayer);
  assert.match(
    html,
    /a-button-main[^>]*href="\/drones\/[^/"]+\/swap"|href="\/drones\/[^/"]+\/swap"[^>]*a-button-main/,
  );
  assert.ok(text.includes("Swap a battery") && text.includes("1 of 2") && text.includes("Tarn Sprayer 30"));
  const [first] = sample.drone.slots;
  const empty = { ...sample.drone, slots: [{ ...first, part: null, since: null, health: null }] };
  const waits = about(empty).text;
  assert.ok(waits.includes("Put a battery in") && waits.includes("No battery is in it."));
  assert.doesNotMatch(waits, /Ready to work|Next test|Parts assessed/, "nothing to say about nothing");
});
test("nothing goes into a drone that is out of use, and its owner can take it back", () => {
  const { html, text } = about(sample.oldDrone);
  assert.ok(text.includes("Out of use. Its history stays") && !html.includes("/swap"));
  assert.ok(links(html).includes(`/drones/${sample.oldDrone.id}/edit`));
});
test("only the owner says what a drone is", () => {
  const edit = (drone, rights) => about(drone, rights).html.includes("/edit");
  assert.ok(edit(sample.drone, ["READ", "ASSET_ADD"]) && edit(sample.drone, ["READ", "FLEETS"]));
  assert.ok(!edit(sample.drone, ["READ", "PART_CHANGE"]));
  assert.ok(!edit({ ...sample.drone, owner: { id: "2", name: "Somebody else" } }, may), "a guest");
  const change = (rights) =>
    show(screen("ChangeDroneScreen"), {
      ...{ who, may: rights, drone: sample.drone, fleets: fleet.fleets },
      ...{ rename: nothing, move: nothing, use: nothing },
    }).text;
  const technician = change(["READ", "ASSET_ADD", "PART_CHANGE"]);
  assert.ok(technician.includes("Code and number") && !technician.includes("out of use"));
  const manager = change(may);
  assert.match(manager, /BAT-0142, MOT-0311, MOT-0312, MOT-0318 and MOT-0314 are still in it/);
  assert.ok(manager.includes("Take it out of use") && manager.includes("Move it"));
});

// New ones

const add = (more) =>
  show(screen("AddDroneScreen"), {
    ...{ who, may, models, fleets: fleet.fleets, limited: false, save: nothing },
    ...more,
  });
test("a new drone asks for its fleet only when there is something to choose", () => {
  const options = (html) => [...html.matchAll(/<option[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(options(add().html).slice(3), [
    "Choose",
    "North farm",
    "South farm",
    "Training",
    "No fleet",
  ]);
  const one = add({ limited: true, fleets: [south] });
  assert.deepEqual(options(one.html).slice(3), ["South farm"], "somebody who works with this fleet only");
  assert.ok(!add({ fleets: [] }).text.includes("Fleet People"), "there are no fleets");
  const chosen = add({ start: { model: models[1].id, fleet: north.id } }).html;
  assert.match(chosen, new RegExp(`value="${models[1].id}" selected`));
  assert.match(chosen, new RegExp(`value="${north.id}" selected`));
  assert.match(add({ start: { model: "nonsense" } }).html, new RegExp(`value="${models[0].id}" selected`));
});
test("without a model, the way to the first one comes first", () => {
  const none = add({ models: [] });
  assert.ok(links(none.html).includes("/drones/models/new?then=drone") && !none.html.includes('id="code"'));
  assert.ok(add({ models: [], may: ["READ", "ASSET_ADD"] }).text.includes("Ask the owner"));
});
test("the form of a model starts with what it has, and says what more places mean", () => {
  const form = (props) => show(screen("DroneModelScreen"), { who, save: nothing, ...props });
  const fresh = form({ then: "drones" });
  assert.match(fresh.html, /id="batteries"[^>]*value="1"|value="1"[^>]*id="batteries"/);
  assert.ok(links(fresh.html).includes("/drones/load"), "back to where somebody came from");
  const change = form({ model: models[1] });
  assert.ok(change.text.includes("Change Tarn Sprayer 30") && change.text.includes("2 batteries, 6 motors"));
});
