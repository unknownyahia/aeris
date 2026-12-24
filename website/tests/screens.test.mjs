import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frontend, load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const { who, now, may, part, model } = sample;
const screen = (name) => load(`screens/${name}.tsx`)[name];
const nothing = async () => ({ ok: true, value: null });

test("the battery screen tells the whole story", () => {
  const props = {
    who,
    now,
    may,
    part,
    model,
    tests: sample.tests,
    results: sample.results,
    integrity: sample.integrity,
  };
  const { text, html } = show(screen("BatteryScreen"), props);
  for (const part of [
    "Battery BAT-0142",
    "83 %",
    "± 1 point",
    "Good",
    "Measured on 12 December 2026 by Sami Haddad on Bench 2",
    "Lost 13 points in 11 months",
    "Since 3 December",
    "21 May to 3 December",
    "Next test by 10 June 2027",
    "It has done 187",
    "History intact",
  ])
    assert.ok(text.includes(part), `"${part}" is missing`);
  assert.match(html, /<s>3\.69 Ah<\/s>/, "a corrected test stays visible, crossed out");
  assert.ok(text.includes("Decimal point was wrong"));
  assert.ok(text.includes("Al Wakra Drone Repair"), "the shop is named, not its person");
});
const battery = (more) => {
  const { tests, results, integrity } = sample;
  return show(screen("BatteryScreen"), {
    ...{ who, now, may, part, model, tests, results, integrity },
    ...more,
  });
};
test("what could speak against a result stands next to it, and so does that nothing does", () => {
  const sure = battery().text;
  assert.match(sure, /A second test two days apart gave the same result/);
  assert.match(
    sure,
    /What supports it A second test says the same 34\.3 ± 0\.4 Ah two days before, by Sami Haddad/,
  );
  assert.match(sure, /It fits the test before it 90% on 14 June\./);
  assert.match(sure, /What could speak against it Nothing that AERIS knows of/);
  assert.ok(!sure.includes("could speak against it What") && !sure.includes("What would make it surer"));

  const { text, html } = battery({ part: sample.doubtedPart });
  assert.match(html, /<a href="#sure">Two things could speak against it<\/a>/, "already next to the number");
  assert.ok(!text.includes("gave the same result"));
  assert.match(text, /A second test says something else 36\.9 ± 0\.4 Ah two days before/);
  assert.match(text, /It lost 13 points in 70 days/);
  assert.match(text, /What people wrote since “It gets warm on one side while charging” On 14 December\./);
  // Words can support a result too, so alone they are no doubt.
  const said = {
    ...sample.doubtedPart,
    findings: sample.doubtedPart.findings.filter((f) => f.says === "SAID"),
  };
  const read = battery({ part: said });
  assert.ok(read.text.includes("One remark to read first") && !read.text.includes('speak against it"'));
  assert.ok(read.text.includes("Nothing that AERIS knows of"));
  assert.match(text, /What would make it surer The report of the device is missing/);
});
test("everything that can be found about a result has words", () => {
  const shapes = fs.readFileSync(path.join(frontend, "../docs/api/openapi.yaml"), "utf8");
  const codes = shapes.match(/\n    Finding:[\s\S]*?enum:\n((?: +- \w+\n)+)/)[1].match(/\w+/g);
  assert.ok(codes.length > 15);
  const all = codes.map((code) => ({ ...part.findings[0], code, says: "AGAINST" }));
  const { html } = battery({ part: { ...part, findings: all } });
  const panel = html.slice(html.indexOf('id="sure"'));
  assert.equal(
    (panel.slice(0, panel.indexOf("</section></div>")).match(/a-strong/g) ?? []).length,
    codes.length,
  );
  assert.doesNotMatch(panel, /undefined|NaN|null/);
});
const result = {
  ...{ who, now, part, model },
  result: sample.results[0],
  test: sample.fullTest,
  protocol: sample.protocols[0],
  device: sample.source,
  results: sample.results,
};
test("one number leads to everything it came from", () => {
  const { text, html } = show(screen("ResultScreen"), result);
  assert.match(text, /How 82\.9% came about/);
  assert.match(
    text,
    /The test measured 34\.0 Ah ± 0\.4 12 December 2026 ÷ The maker states 41 Ah counts as exact HX-41 = That leaves 82\.9 % ± 1\.0 points Good/,
  );
  assert.match(text, /Data sheet, page 2: “41 Ah at 0\.2C and 23 °C”/, "word for word");
  assert.match(text, /checked by Dr\. Amina Rahman on 2 November 2026/);
  assert.match(text, /Bench 2, certificate until 30 April 2027/);
  assert.match(
    text,
    /Started at 22\.4 °C\. Allowed: 20 to 25 °C\. Discharged with 8\.2 A\. Allowed: 8\.2 A, ± 2%/,
  );
  assert.match(text, /CAPACITY-RETENTION 1, calculated on 12 December 2026/);
  assert.equal(text.split("Not met").length, 1);
  assert.match(html, /href="\/models\//);
  for (const other of sample.results.slice(1)) assert.ok(html.includes(`/results/${other.id}"`));
});
test("a result without a number says which condition was not met", () => {
  const { text } = show(screen("ResultScreen"), { ...result, result: sample.noResult });
  assert.match(text, /Why there is no number/);
  assert.match(
    text,
    /The device was calibrated on that day Not met The test device was not calibrated on that day/,
  );
  assert.ok(!text.includes("30 April 2027"), "the certificate of today says nothing about that day");
  assert.equal(text.split("Not met").length - 1, 2);
});
test("a result that was replaced stays and leads to the newer one", () => {
  const { text, html } = show(screen("ResultScreen"), { ...result, result: sample.oldResult });
  assert.match(text, /A newer result has replaced this one/);
  assert.ok(html.includes(`/results/${sample.results[0].id}">See the newer one</a>`));
  const back = {
    ...result,
    result: { ...sample.oldResult, withdrawn: true },
    test: sample.correctedTests[4],
  };
  assert.match(
    show(screen("ResultScreen"), back).text,
    /This result no longer counts It was another battery/,
  );
});
test("the whole history names who did it, and leads to the drone", () => {
  const of = { kind: "part", id: part.id, code: part.code };
  const page = {
    who,
    now,
    of,
    entries: sample.partHistory,
    next: "a/b",
    older: false,
    integrity: sample.integrity,
  };
  const { text, html } = show(screen("HistoryScreen"), page);
  assert.match(text, /Everything that happened to BAT-0142/);
  assert.match(html, /Put into <a[^>]*href="\/drones\/[^"]+"[^>]*><span class="a-whole">AX-07<\/span><\/a>/);
  assert.match(text, /83% left, in AX-07 Sami Haddad 18/);
  assert.match(text, /Decimal point was wrong Al Wakra Drone Repair 15/, "the shop is named, not its person");
  assert.match(html, /\/history\?from=a%2Fb"/);
  assert.ok(!text.includes("Back to the newest"));
});
test("a motor is no battery, and nobody guesses its health", () => {
  const { motorPart, motorHistory: history, integrity } = sample;
  const { text, html } = show(screen("PartScreen"), { who, now, part: motorPart, history, integrity });
  assert.match(text, /Motor MOT-0318 In drone AX-07 since 19 October/);
  assert.match(text, /Serial number HMS-42226/);
  assert.match(text, /a checked method for batteries only/);
  assert.doesNotMatch(text, /battery MOT|\d%|Not enough data/i);
  assert.doesNotMatch(html, /\/test"|\/decide"/);
});
/** Everything that shows how good a battery is. The history gets its sentences from the backend. */
test("a simulated result says so on every screen", () => {
  const made = (health) => health && { ...health, simulated: true };
  const madePart = { ...part, health: made(part.health) };
  const everywhere = (value) =>
    JSON.parse(JSON.stringify(value).replaceAll('"simulated":false', '"simulated":true'));
  const { fleet, work, drone, batteries, changed, history, integrity, decisions, weakTests } = sample;
  const screens = {
    BatteryScreen: { who, now, may, part: madePart, model, tests: [], results: [], integrity },
    ResultScreen: { ...result, result: everywhere(sample.results[0]) },
    PartsScreen: { who, now, batteries: everywhere(batteries), changed: everywhere(changed) },
    DroneScreen: { who, now, may, drone: everywhere(drone), history, integrity },
    FleetScreen: { who, now, may, ...everywhere(fleet), filter: {} },
    WorkQueueScreen: { who, now, work: everywhere(work) },
    ReportsScreen: {
      ...{ who, now, may, numbers: sample.yearInNumbers, lessons: [] },
      decisions: everywhere(decisions),
    },
    DecisionScreen: { who, now, decision: everywhere(decisions[0]), write: nothing },
    OutcomeScreen: { who, now, decision: everywhere(decisions[0]), save: nothing },
    ToDoScreen: { who, now, item: everywhere(work.items[0]), solvers: [], mayChange: true, change: nothing },
    DecideScreen: {
      ...{ who, now, model, part: madePart, tests: weakTests, results: [], alike: [] },
      save: nothing,
    },
    SwapScreen: {
      ...{ now, drone, organisationId: who.organisationId, volts: {} },
      slot: everywhere(drone.slots[0]),
      ...{ out: madePart, next: everywhere(sample.spare()) },
    },
    PhoneBatteryScreen: { part: madePart, now, may, organisationId: who.organisationId },
    SwapDroneScreen: { may, part, drones: everywhere(fleet).list.items },
    SwapPartScreen: { may, drone, slot: everywhere(drone.slots[0]), shelf: everywhere(batteries.items) },
    OtherBattery: { part: everywhere(batteries.items[0]) },
  };
  for (const [name, props] of Object.entries(screens)) {
    assert.match(show(screen(name), props).text, /simulated/i, `${name} hides it`);
    const real = JSON.parse(JSON.stringify(props).replaceAll('"simulated":true', '"simulated":false'));
    const { text } = show(screen(name), { ...props, ...real });
    assert.doesNotMatch(text, /simulated/i, `${name} says it about real ones`);
  }
});
test("a battery without a test says what is missing instead of a number", () => {
  const props = {
    who,
    now,
    may,
    part: { ...part, health: sample.health(null), findings: [], nextTestDue: null },
    model,
    tests: [],
    results: [],
    integrity: sample.integrity,
  };
  const { text, html } = show(screen("BatteryScreen"), props);
  assert.ok(text.includes("Not enough data") && text.includes("Nobody has measured the capacity yet"));
  assert.doesNotMatch(html, /a-caliper|a-result|id="sure"/);
});
test("a broken history is a warning, not a detail", () => {
  const props = {
    who,
    now,
    may,
    part,
    model,
    tests: sample.tests,
    results: sample.results,
    integrity: {
      ...sample.integrity,
      intact: false,
      problems: [{ position: 12, record: "a test", problem: "the record was changed" }],
    },
  };
  const { text } = show(screen("BatteryScreen"), props);
  assert.ok(text.includes("The history does not add up") && !text.includes("History intact"));
  assert.ok(text.includes("Record 12 was changed after it was saved. Do not rely on it"));
});
test("simulated results are marked on the first look", () => {
  const props = {
    who,
    now,
    may,
    part: { ...part, health: { ...part.health, simulated: true } },
    model,
    tests: [],
    results: [],
    integrity: sample.integrity,
  };
  assert.ok(show(screen("BatteryScreen"), props).text.includes("Simulated"));
});
test("a battery that flew says how often and how long, and flights that never happened say so", () => {
  const { tests, results, integrity } = sample;
  const seen = (flights) =>
    show(screen("BatteryScreen"), {
      ...{ who, now, may, model, tests, results, integrity },
      part: { ...part, flights },
    }).text;
  assert.match(seen(part.flights), /Flights 214 flights, 52 h 8 min in the air The last one on 21 December/);
  const one = { count: 1, minutes: null, last: part.flights.last, simulated: true };
  assert.match(seen(one), /Flights 1 flight The last one on 21 December Simulated/);
  assert.ok(!seen(null).includes("Flights"));
});
test("whoever looked at a battery has a name, and by hand is no device", () => {
  const { testedBy } = load("screens/battery-facts.ts");
  const looked = { ...sample.tests[0], source: { id: "x", name: "By hand", kind: "PERSON" } };
  assert.equal(testedBy(looked, who.organisationId, " on "), looked.person.name);
  assert.match(testedBy(sample.tests[0], who.organisationId, " on "), / on Bench \d$/);
});
test("a tester that sends its results itself is marked", () => {
  const { text } = show(screen("DevicesScreen"), {
    who,
    now,
    may,
    sources: sample.sources,
    add: nothing,
    change: nothing,
  });
  assert.equal(text.split("Sends its results itself").length - 1, 1);
  assert.match(text, /Bench 2 Sends its results itself/);
});
test("people see only the buttons they may use", () => {
  const props = {
    who,
    now,
    part,
    model,
    tests: sample.tests,
    results: sample.results,
    integrity: sample.integrity,
  };
  const auditor = show(screen("BatteryScreen"), { ...props, may: ["READ", "EXPORT"] }).html;
  assert.doesNotMatch(auditor, /\/decide"|\/test"|\/share"/);
  const technician = show(screen("BatteryScreen"), {
    ...props,
    may: ["READ", "PART_CHANGE", "EVIDENCE_ADD"],
  }).html;
  assert.match(technician, /\/test"/);
  assert.doesNotMatch(technician, /\/decide"/);
  assert.doesNotMatch(
    show(screen("DroneScreen"), {
      who,
      now,
      may: ["READ"],
      drone: sample.drone,
      history: [],
      integrity: sample.integrity,
    }).html,
    /\/swap/,
  );
  assert.doesNotMatch(
    show(screen("PhoneBatteryScreen"), { part, now, may: ["READ"] }).html,
    /\/swap|\/test"/,
  );
});
test("the work queue puts every kind of to-do into two plain sentences", () => {
  const { sentence, solveAt } = load("screens/WorkQueueScreen.tsx");
  const says = sample.work.items.map((i) => sentence(i, now));
  assert.deepEqual(
    says.map((s) => s.title),
    [
      "56% is left, and it still flies in AX-08",
      "58% is left, and nobody has decided",
      "The last test is 203 days old",
      "In a drone for 48 days, never tested",
      "Two batteries carry the same number",
      "Did the repair work?",
      "Never tested",
      "Tests are wrong again and again: “Decimal point was wrong”",
      "It has to come out of AX-04",
    ],
  );
  assert.ok(says.every((s) => /[.?]$/.test(s.why.trim())));
  assert.ok(sample.work.items.every((i) => !solveAt(i).includes("undefined")));
});
test("an empty work queue says when the next test is due", () => {
  const props = { who: { ...who, toDos: 0 }, now, work: { ...sample.work, items: [] } };
  const { text } = show(screen("WorkQueueScreen"), props);
  assert.ok(
    text.includes("Nothing needs you") && text.includes("The next test is due on 4 January, for BAT-0137."),
  );
});
test("only an owner sees how to invite people", () => {
  const props = { who, now, ...sample.staff, invite: nothing, withdraw: nothing };
  assert.ok(show(screen("PeopleScreen"), { ...props, may: ["PEOPLE"] }).text.includes("Invite someone"));
  const { text } = show(screen("PeopleScreen"), { ...props, may });
  assert.ok(!text.includes("Invite someone") && !text.includes("Withdraw") && text.includes("Sami Haddad"));
});
/** The table of docs/access.md, so the pages are tested against the same words that people read. */
const rights = () => {
  const roles = ["OWNER", "FLEET_MANAGER", "TECHNICIAN", "ASSESSOR", "AUDITOR"];
  const table = Object.fromEntries(roles.map((role) => [role, []]));
  const file = path.join(frontend, "../docs/access.md");
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const permission = line.startsWith("|") && line.match(/\(`([A-Z_]+)`\)/)?.[1];
    if (permission)
      line
        .split("|")
        .slice(2, 7)
        .forEach((cell, i) => cell.trim().startsWith("yes") && table[roles[i]].push(permission));
  }
  return table;
};
test("in the settings, each role sees exactly the buttons it may use", () => {
  const { me, staff } = sample;
  const seen = Object.entries(rights()).map(([role, may]) => {
    const here = { who: { ...who, preview: false }, now, may };
    const people = show(screen("PeopleScreen"), { ...here, ...staff, invite: nothing, withdraw: nothing });
    const one = { ...here, ...staff, member: staff.members[2], save: nothing, end: nothing };
    const person = show(screen("PersonScreen"), one);
    const fleets = show(screen("FleetsScreen"), { ...here, ...staff, add: nothing, rename: nothing });
    const own = { ...me, role, permissions: may };
    const devices = { ...here, sources: sample.sources, add: nothing, change: nothing };
    const protocols = { ...here, protocols: sample.protocols, activate: nothing };
    const models = { ...here, types: sample.types, next: null, drones: sample.droneModels };
    const mine = show(screen("OrganisationScreen"), { ...here, me: own, rename: nothing, open: nothing });
    return [
      role,
      people.text.includes("Invite someone") && /settings\/people\/[0-9a-f-]{36}/.test(people.html),
      person.text.includes("Take away the access") && person.text.includes("Which fleets"),
      fleets.text.includes("Add a fleet") && fleets.text.includes("Rename"),
      mine.text.includes("Save the name"),
      show(screen("DevicesScreen"), devices).text.includes("Add a test device") &&
        show(screen("ProtocolsScreen"), protocols).text.includes("Use this protocol") &&
        show(screen("ModelsScreen"), models).text.includes("Add a model") &&
        /\/edit"[^]*Add a document/.test(
          show(screen("ModelScreen"), { ...here, type: sample.type, documents: sample.documents }).html,
        ),
    ];
  });
  assert.deepEqual(seen, [
    ["OWNER", true, true, true, true, true],
    ["FLEET_MANAGER", false, false, true, false, true],
    ["TECHNICIAN", false, false, false, false, false],
    ["ASSESSOR", false, false, false, false, true],
    ["AUDITOR", false, false, false, false, false],
  ]);
});
test("nobody can change the own role", () => {
  const { staff, everything } = sample;
  const mine = { who, now, may: everything, ...staff, member: staff.members[1], save: nothing, end: nothing };
  const { text } = show(screen("PersonScreen"), mine);
  assert.match(text, /This is you\. Only another owner/);
  assert.ok(!text.includes("Which fleets") && !text.includes("Take away"));
});
test("the settings show only pages that exist, and other organisations can be opened", () => {
  const props = { who: { ...who, preview: false }, me: sample.me, rename: nothing, open: nothing };
  const { html, text } = show(screen("OrganisationScreen"), props);
  const app = path.join(frontend, "src/app/(aeris)");
  for (const [, address] of html.matchAll(/href="(\/settings\/[a-z]+)"/g))
    assert.ok(fs.existsSync(path.join(app, address, "page.tsx")), address);
  assert.match(text, /Al Wakra Drone Repair Technician Open/);
  assert.match(text, /Sample data This organisation belongs to the demo/);
});
/** Is there a page for this address? Folders like [id] stand for anything. */
function exists(address) {
  let folders = [path.join(frontend, "src/app/(aeris)"), path.join(frontend, "src/app")];
  for (const part of address.split(/[?#]/)[0].split("/").filter(Boolean))
    folders = folders.flatMap((folder) =>
      fs
        .readdirSync(folder, { withFileTypes: true })
        .filter((f) => f.isDirectory() && (f.name === part || /^\[\w+\]$/.test(f.name)))
        .map((f) => path.join(folder, f.name)),
    );
  return folders.some(
    (f) => fs.existsSync(path.join(f, "page.tsx")) || fs.existsSync(path.join(f, "route.ts")),
  );
}
test("no link leads to a page that does not exist yet", () => {
  const here = { who: { ...who, preview: false }, now, may: sample.everything };
  const battery = { ...here, part, model, tests: sample.correctedTests, results: sample.results };
  const of = { kind: "part", id: part.id, code: part.code };
  const { integrity } = sample;
  const pages = [
    show(screen("DroneScreen"), { ...here, drone: sample.drone, history: sample.history, integrity }),
    show(screen("HistoryScreen"), { ...here, of, entries: sample.partHistory, next: "more", integrity }),
    show(screen("HistoryScreen"), {
      ...here,
      of: { kind: "drone", id: sample.drone.id, code: sample.drone.code },
      entries: sample.history,
      older: true,
      integrity,
    }),
    show(screen("ResultScreen"), { ...result, ...here }),
    show(screen("PartScreen"), { ...here, part: sample.motorPart, history: sample.motorHistory, integrity }),
    show(screen("BatteryScreen"), { ...battery, integrity: sample.integrity }),
    show(screen("BatteryScreen"), { ...battery, tests: [], integrity: sample.integrity }),
    show(screen("PartsScreen"), { ...here, batteries: sample.batteries, changed: sample.changed }),
    show(screen("DevicesScreen"), { ...here, sources: sample.sources, add: nothing, change: nothing }),
    show(screen("ProtocolsScreen"), { ...here, protocols: sample.protocols, activate: nothing }),
    show(screen("TestNotPossible"), { part, missing: "device", maySetUp: true }),
    show(screen("ModelsScreen"), {
      ...here,
      ...{ types: sample.types, next: null, drones: sample.droneModels },
    }),
    ...[sample.fleet, sample.longFleet].map((fleet) =>
      show(screen("FleetScreen"), { ...here, ...fleet, filter: { search: "AX" }, later: true }),
    ),
    show(screen("FleetScreen"), {
      ...{ ...here, fleets: [], filter: {} },
      list: { items: [], next: null, counts: { all: 0, good: 0, worn: 0, weak: 0, none: 0 }, withWork: 0 },
    }),
    ...["AddDroneScreen", "ManyDronesScreen"].flatMap((name) =>
      [sample.droneModels, []].map((models) =>
        show(screen(name), { ...here, models, fleets: sample.fleet.fleets, limited: false, save: nothing }),
      ),
    ),
    show(screen("ChangeDroneScreen"), {
      ...{ ...here, drone: sample.drone, fleets: [] },
      ...{ rename: nothing, move: nothing, use: nothing },
    }),
    show(screen("DroneModelScreen"), { ...here, then: "drone", save: nothing }),
    show(screen("SwapDroneScreen"), { ...here, part, drones: [] }),
    show(screen("SwapPartScreen"), { ...here, drone: sample.drone, slot: sample.drone.slots[0], shelf: [] }),
    ...sample.types.map((type) =>
      show(screen("ModelScreen"), { ...here, type, documents: sample.documents }),
    ),
    show(screen("ModelFormScreen"), { ...here, from: sample.type, save: nothing }),
    show(screen("ModelFormScreen"), { ...here, from: null, save: nothing }),
    show(screen("WorkQueueScreen"), { ...here, work: { ...sample.work, next: "more" }, later: true }),
    show(screen("WorkQueueScreen"), {
      ...{ ...here, work: { ...sample.work, items: [] }, invites: true },
      first: { drones: false, batteries: false, inside: false, tester: false, protocol: false, test: false },
    }),
    ...sample.work.items.map((item) =>
      show(screen("ToDoScreen"), {
        ...here,
        item: { ...item, status: "OPEN" },
        solvers: sample.solvers,
        mayChange: true,
        change: nothing,
      }),
    ),
    ...[...sample.decisions, sample.sellersDecision].map((decision) =>
      show(screen("DecisionScreen"), {
        ...here,
        decision: { ...decision, replaces: decision.id },
        mayDecide: true,
        maySpeak: true,
        write: nothing,
      }),
    ),
    show(screen("DecideScreen"), {
      ...battery,
      part: sample.weakPart,
      tests: sample.weakTests,
      alike: sample.decisions,
      save: nothing,
    }),
    show(screen("OutcomeScreen"), { ...here, decision: sample.decisions[2], save: nothing }),
    show(screen("LabelScreen"), { ...here, part: sample.part, replace: nothing }),
    show(screen("LabelsScreen"), { ...here, labels: { items: sample.partLabels, next: "x" } }),
    show(screen("LessonScreen"), { ...here, lesson: sample.openLesson, mayAnswer: true, save: nothing }),
    show(screen("ReportsScreen"), {
      ...here,
      numbers: sample.yearInNumbers,
      decisions: sample.decisions,
      lessons: [sample.openLesson, sample.answeredLesson],
    }),
  ];
  const links = pages.flatMap(({ html }) => [...html.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]));
  assert.ok(links.length > 30, `only ${links.length} links`);
  assert.deepEqual([...new Set(links.filter((l) => l !== "/" && !exists(l)))], []);
});
test("a form opens only for somebody who may send it", () => {
  const folder = path.join(frontend, "src/app/(aeris)");
  const forms = fs
    .readdirSync(folder, { recursive: true })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) =>
      /^(?:parts|models|drones|decisions)\/.+\/\w+\/page\.tsx$|^(?:parts|models)\/new\/page\.tsx$|^drones\/(?:new|load|models\/\[id\])\/page\.tsx$/.test(
        file,
      ),
    );
  // Everybody may look at the numbers of a battery. The forms on that page ask for themselves.
  const toLookAt = [
    "parts/[id]/number/page.tsx",
    "parts/[id]/history/page.tsx",
    "parts/[id]/passport/page.tsx",
    "parts/[id]/label/page.tsx",
    "drones/[id]/history/page.tsx",
    "drones/[id]/flight/page.tsx",
  ];
  assert.ok(forms.length > 6 && toLookAt.every((file) => forms.includes(file)));
  // Two pages load the same data, and ask in one place.
  const both = fs.readFileSync(path.join(frontend, "src/server/new-drones.ts"), "utf8");
  assert.match(both, /if \(!may\.includes\("ASSET_ADD"\)\) notFound\(\)/);
  for (const file of forms)
    if (!toLookAt.includes(file))
      assert.match(
        fs.readFileSync(path.join(folder, file), "utf8"),
        /if \(!(?:may\.includes\("[A-Z_]+"\)|mayCorrect\(|mayDecide\()|const missing = !may\.includes|await forNewDrones\(/,
        `/${file.replace("/page.tsx", "")} opens for everybody who knows its address`,
      );
});

test("a test device says how long its certificate is valid", () => {
  const { calibration } = load("screens/DevicesScreen.tsx");
  const says = (more) => calibration({ ...sample.source, ...more }, "2026-12-22T09:00:00Z");
  assert.deepEqual(says({ calibratedUntil: "2027-04-30" }), { tone: "good", says: "Valid until 30 April" });
  assert.equal(says({ calibratedUntil: "2027-01-21" }).tone, "worn", "30 days before the end");
  assert.equal(says({ calibratedUntil: "2027-01-22" }).tone, "good", "31 days before the end");
  assert.equal(says({ calibratedUntil: "2026-12-22" }).tone, "worn", "it is valid on its last day");
  assert.equal(says({ calibratedUntil: "2026-12-21" }).tone, "weak");
  assert.equal(says({ calibratedUntil: null }).tone, "weak");
  assert.equal(says({ calibratedUntil: "2027-04-30", active: false }).says, "Switched off");
  assert.equal(says({ kind: "PERSON", calibratedUntil: null }), null, "a person has no certificate");
});
test("every value that a test can hold has a word", () => {
  const folder = path.join(frontend, "../backend/src/main/resources/db/migration");
  const sql = fs.readFileSync(path.join(folder, "V3__evidence_on_the_part.sql"), "utf8");
  const list = sql.slice(sql.indexOf("INSERT INTO evidence_property"));
  const codes = [...list.slice(0, list.indexOf(";")).matchAll(/^\s+\('([A-Z_]+)'/gm)].map((m) => m[1]);
  assert.ok(codes.length >= 20);
  assert.deepEqual(codes, Object.keys(load("text/en.ts").en.properties));
});
test("everything that the check of a history can find has a sentence", () => {
  const folder = path.join(frontend, "../backend/src/main/resources/db/migration");
  const sql = fs.readFileSync(path.join(folder, "V11__history_for_people.sql"), "utf8");
  const check = sql.slice(sql.indexOf("FUNCTION check_history"));
  const found = [...check.slice(0, check.indexOf("END $$;")).matchAll(/'([a-z ]+)'::text/g)].map((m) => m[1]);
  assert.deepEqual(found, [
    "the chain is broken here",
    "the record is missing",
    "the record was changed",
    "links are missing at the end",
    "the record has no seal",
  ]);
  const { historyProblems } = load("text/en.ts").en;
  assert.deepEqual(found.toSorted(), Object.keys(historyProblems).toSorted());
});
test("a result that is too old stays visible and says so", () => {
  const old = { ...part.health, reasons: ["TEST_TOO_OLD"], simulated: true };
  const tests = sample.tests.map((x) => ({ ...x, basis: "SIMULATED" }));
  const props = { who, now, may, part: { ...part, health: old, nextTestDue: null }, model, tests };
  const more = { results: sample.results, integrity: sample.integrity };
  const { text } = show(screen("BatteryScreen"), { ...props, ...more });
  assert.ok(text.includes("83 %") && text.includes("Simulated"));
  assert.ok(text.includes(load("text/en.ts").en.battery.old) && !text.includes("agrees"));
});
test("when a test is not possible, the page says why and leads to the place", () => {
  const page = (missing, maySetUp) => show(screen("TestNotPossible"), { part, missing, maySetUp });
  assert.match(page("device", true).html, /href="\/settings\/devices"/);
  assert.doesNotMatch(page("device", false).html, /settings\/devices/);
  assert.match(page("capacity", true).text, /The rated capacity of this model is missing/);
  assert.match(page("permission", true).text, /Your role does not add tests/);
});
test("the first page of a new person offers both ways in", () => {
  const props = { me: { ...sample.me, memberships: [] }, create: nothing };
  const { text, html } = show(screen("JoinScreen"), props);
  assert.match(text, /Welcome, Khalid Al-Marri.*Create an organisation.*I have an invitation/);
  assert.match(html, /<option value="QA" selected="">Qatar<\/option>/);
  assert.ok((html.match(/<option/g) ?? []).length > 240);
});

test("every place of the menu has its page, and every page finds everything", () => {
  const { Frame } = load("ui/layout.tsx");
  const { html } = show(Frame, { who, active: "work", children: "" });
  const pages = path.join(frontend, "src/app/(aeris)");
  const places = [...html.matchAll(/href="(\/[a-z/]*)"/g)].map((m) => m[1]);
  assert.ok(new Set(places).size >= 7);
  for (const place of new Set(places))
    assert.ok(fs.existsSync(path.join(pages, place, "page.tsx")), `${place} leads nowhere`);
  assert.match(html, new RegExp(`data-search="${who.organisationId}" aria-keyshortcuts="/"`));
});
test("a drone without a complete result says why", () => {
  const props = {
    who,
    now,
    may,
    drone: sample.drone,
    history: sample.history,
    integrity: sample.integrity,
  };
  const { text, html } = show(screen("DroneScreen"), props);
  assert.ok(text.includes("four parts have never been tested") && text.includes("1 of 5"));
  assert.match(html, /Drone AX-07 from above, with four motors\. Battery: 83% left, good/);
});
const { checkTest } = load("screens/test-check.ts");
const good = {
  DISCHARGE_CAPACITY: "34,1",
  UNCERTAINTY: "0.4",
  DISCHARGE_ENERGY: "1748",
  DISCHARGE_CURRENT: "8.2",
  CUTOFF_VOLTAGE: "42",
  TEMPERATURE_START: "23",
  TEMPERATURE_MAX: "31",
};
const last = { capacityAh: 34, uncertaintyAh: 0.4 };
const check = (more, before = last) => checkTest({ ...good, ...more }, sample.protocol.body, 41, before);
test("the form helps while someone types", () => {
  assert.deepEqual([check({}).ok, check({}).says], [true, "Good. Like the last test"]);
  assert.equal(check({ DISCHARGE_CAPACITY: "" }).says, "Type the capacity");
  assert.equal(check({ DISCHARGE_CAPACITY: "0" }).ok, false);
  assert.equal(check({ DISCHARGE_CAPACITY: "34100" }).says, "Is that in mAh? Then it is 34.1 Ah");
  assert.equal(check({ DISCHARGE_CAPACITY: "55" }).says, "More than it had when new");
  assert.equal(check({ UNCERTAINTY: "" }).field, "UNCERTAINTY");
  assert.equal(check({ CUTOFF_VOLTAGE: "" }).says, "Stopped at is missing");
  assert.equal(check({ CYCLE_COUNT: "" }).ok, true, "what is only asked for may stay empty");
  assert.deepEqual(
    [check({ DISCHARGE_CAPACITY: "28" }).says, check({ DISCHARGE_CAPACITY: "28" }).ok],
    ["Worn. Much less than last time", true],
  );
  assert.equal(check({ DISCHARGE_CAPACITY: "20" }).tone, "weak");
  assert.equal(check({}, null).says, "Good");
});
test("the form takes numbers that are true, and says at once when they give no result", () => {
  const kept = "The test is kept, and gives no result.";
  assert.deepEqual(check({ TEMPERATURE_START: "31" }), {
    ...{ ok: true, tone: "worn", percent: null },
    says: `At the start: the protocol wants 20 to 25\u00a0°C. ${kept}`,
  });
  assert.equal(
    check({ DISCHARGE_CURRENT: "20.5" }).says,
    `Current: the protocol wants 8.04 to 8.36\u00a0A. ${kept}`,
  );
  for (const inside of ["8.04", "8,36", "8.363"])
    assert.equal(check({ DISCHARGE_CURRENT: inside }).says, "Good. Like the last test");
});
