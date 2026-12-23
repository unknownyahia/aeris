// What a technician does with a phone in the hand: scan, swap, and never lose anything.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frontend, load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const { who, now, may, part, drone } = sample;
const screen = (name) => load(`screens/${name}.tsx`)[name];
const { text: words } = load("text/index.ts");

// The camera

const { addressFor, closeOf, labelIn, nextOf, purposeOf } = load("screens/scan-facts.ts");
const label = sample.label.token;
test("a camera reads a label of AERIS, whatever stands around its code, and nothing else", () => {
  for (const read of [
    `HTTPS://AERIS.EXAMPLE/P/${label}`,
    `http://localhost:3206/p/${label.toLowerCase()}/`,
    ` ${label} `,
  ])
    assert.equal(labelIn(read), label, read);
  for (const read of ["https://halden.example/hx-41", `https://evil.example/x${label}`, "", label.slice(1)])
    assert.equal(labelIn(read), null, read);
});
test("the address of the camera says what for, so a reload and the way back work", () => {
  const [d, p] = [drone.id, part.id];
  const swap = purposeOf({ drone: d, slot: "BATTERY_PRIMARY", in: p });
  assert.deepEqual(swap, { drone: d, slot: "BATTERY_PRIMARY" });
  assert.equal(addressFor("/scan/type", swap), `/scan/type?drone=${d}&slot=BATTERY_PRIMARY`);
  assert.equal(closeOf(swap), `/drones/${d}/swap?slot=BATTERY_PRIMARY`);
  assert.deepEqual(purposeOf({ in: p }), { in: p });
  assert.equal(closeOf({ in: p }), `/parts/${p}/swap`);
  assert.deepEqual(purposeOf({}), {});
  assert.equal(closeOf({}), "/");
  // Nobody gets this page to lead somewhere else.
  for (const asked of [{ in: "//evil.example" }, { drone: d, slot: "a&x=1" }, { drone: d }, { in: [p, p] }])
    assert.deepEqual(purposeOf(asked), {}, JSON.stringify(asked));
});
test("after the scan it goes on by itself: to the battery, or into the swap that was begun", () => {
  const [inDrone, loose] = [sample.summary("0142"), sample.summary("0144")];
  assert.equal(nextOf(inDrone, {}), `/scan/${inDrone.id}`);
  assert.equal(nextOf(loose, { drone: "d", slot: "S" }), `/drones/d/swap?slot=S&in=${loose.id}`);
  const { drone: its } = inDrone.where;
  // The battery that comes out says which drone it is, so nobody has to look for it in a list.
  assert.equal(nextOf(inDrone, { in: "x" }), `/drones/${its.id}/swap?slot=${its.slot}&in=x`);
  assert.equal(nextOf(loose, { in: "x" }), null, "it is in no drone, so it cannot come out");
});
test("whatever the camera cannot do, there is a way on", () => {
  const says = words.scan.says;
  for (const state of ["starting", "looking", "found", ...Object.keys(says)]) {
    const { text, html } = show(screen("ScanScreen"), {
      ...{ state, title: "Scan a label", code: "BAT-0142", closeHref: "/", typeHref: "/scan/type" },
    });
    assert.match(html, /role="status"/);
    assert.ok(html.includes('href="/scan/type"'), state);
    if (says[state]) assert.ok(text.includes(says[state][0]) && text.includes(says[state][1]), state);
  }
});

// The swap

const { checksOf } = load("screens/swap-facts.ts");
const slot = drone.slots[0];
const asked = (next, more = {}) =>
  checksOf({
    ...{ now, droneId: drone.id, slot, out: part, volts: sample.volts, mine: who.organisationId },
    ...{ next: sample.spare(next), ...more },
  });
const said = (checks) => checks.map(({ tone, title }) => `${tone}: ${title}`);
test("before a swap, AERIS says what a careful colleague would say", () => {
  assert.deepEqual(said(asked({})), [
    "good: Nobody else is using it",
    "good: The same model as before",
    "good: Tested 5 days ago",
  ]);
  const other = { type: { ...part.type, id: Object.keys(sample.volts)[1], name: "Halden HX-22" } };
  assert.ok(said(asked(other)).includes("weak: Another voltage: 44.4 V instead of 51.8 V"));
  const volts = { ...sample.volts, [other.type.id]: 52.2 };
  assert.ok(said(asked(other, { volts })).includes("good: Another model, with the same voltage"));
  assert.ok(said(asked(other, { volts: {} })).includes("worn: Another model"), "nobody knows the voltage");
  assert.ok(said(asked({ health: sample.health(22.8, "2026-12-07") })).includes("weak: Only 56% is left"));
  assert.ok(said(asked({ health: null })).includes("worn: Never tested"));
  assert.equal(asked({}, { out: null }).length, 2, "an empty place has nothing to compare with");
  assert.ok(
    [asked(other), asked({ health: null })].flat().every((check) => !check.stops),
    "a person decides",
  );
});
test("only what AERIS would refuse stops a swap, and that stands first", () => {
  const stops = (next) => asked(next).filter((check) => check.stops);
  const at = (where) => stops({ where: { since: now, ...where } }).map((check) => check.title);
  assert.deepEqual(
    at({ state: "WITH_OTHER_ORGANISATION", holder: { id: "2", name: "Al Wakra Drone Repair" } }),
    ["It is with Al Wakra Drone Repair"],
  );
  assert.deepEqual(at({ state: "RETIRED" }), ["It is out of use"]);
  assert.deepEqual(at({ state: "INSTALLED", drone: { id: drone.id, code: drone.code, slot: slot.code } }), [
    "It is in this place already",
  ]);
  const elsewhere = { state: "INSTALLED", drone: { id: "x", code: "AX-08", slot: slot.code } };
  assert.deepEqual(at(elsewhere), [], "people move batteries from drone to drone");
  assert.ok(said(asked({ where: elsewhere })).includes("worn: It is still in AX-08"));

  const decided = (route, more = {}) => ({
    latestDecision: { ...sample.decisions[0], route, outcomes: [], ...more },
  });
  for (const route of ["RECYCLE", "HARVEST"]) {
    assert.equal(stops(decided(route)).length, 1, route);
    assert.equal(asked(decided(route))[0].stops, true);
  }
  for (const route of ["KEEP", "TEST_AGAIN", "REUSE", "REPAIR", "REFURBISH"])
    assert.equal(stops(decided(route)).length, 0, route);
  assert.ok(said(asked(decided("REPAIR"))).includes("worn: First: repair it"));
  const other = { organisation: { id: "2", name: "The owner of before" } };
  assert.equal(stops(decided("RECYCLE", other)).length, 0, "the decision of the last owner binds nobody");
});
test("the page before a swap has one main button, and it does nothing when AERIS would refuse", () => {
  const props = {
    ...{ now, drone, slot, out: part, volts: sample.volts },
    organisationId: who.organisationId,
  };
  const main = (next) => {
    const { html, text } = show(screen("SwapScreen"), { ...props, next });
    const [, button] = html.match(/<button([^>]*a-button-main[^>]*)>/);
    return { text, off: /disabled/.test(button) };
  };
  const ready = main(sample.spare());
  assert.ok(!ready.off && ready.text.includes("Save the swap"));
  const stopped = main(sample.spare({ where: { state: "RETIRED", since: now } }));
  assert.ok(stopped.off && stopped.text.includes("This cannot be saved"));
  const out = main(null);
  assert.ok(!out.off && out.text.includes("It is out") && out.text.includes("Why does it come out?"));
  assert.ok(!out.text.includes("goes in"));
});
test("from the battery to the saved swap, three taps are enough", () => {
  const phone = (one) =>
    show(screen("PhoneBatteryScreen"), { part: one, now, may, organisationId: who.organisationId }).html;
  const main = (html) =>
    html
      .match(/<a[^>]*a-button-main[^>]*>/)[0]
      .match(/href="([^"]+)"/)[1]
      .replaceAll("&amp;", "&");
  const its = part.where.drone;
  // 1. "Swap it"  2. "Scan the one that goes in", and the camera goes on by itself  3. "Save the swap"
  assert.equal(main(phone(part)), `/drones/${its.id}/swap?slot=${its.slot}`);
  const what = show(screen("SwapPartScreen"), { may, drone, slot, shelf: [] });
  assert.equal(main(what.html), `/scan?drone=${drone.id}&slot=${slot.code}`);
  // The other way round. 1. "Put it into a drone"  2. "Scan the battery that comes out"  3. "Save the swap"
  const spare = sample.spare();
  assert.equal(main(phone(spare)), `/parts/${spare.id}/swap`);
  const which = show(screen("SwapDroneScreen"), { may, part: spare, drones: sample.fleet.list.items });
  assert.equal(main(which.html), `/scan?in=${spare.id}`);
});
test("whoever has nothing yet finds the way to the first drone and the first battery", () => {
  const drones = (rights) => show(screen("SwapDroneScreen"), { may: rights, part, drones: [] }).html;
  const batteries = (rights, place = slot) =>
    show(screen("SwapPartScreen"), { may: rights, drone, slot: place, shelf: [] }).html;
  assert.match(drones(may), /href="\/drones\/new"/);
  assert.match(batteries(may), /href="\/parts\/new"/);
  assert.doesNotMatch(drones(["READ", "PART_CHANGE"]) + batteries(["READ", "PART_CHANGE"]), /\/new"/);
  assert.doesNotMatch(batteries(may, drone.slots[1]), /\/new"/, "there is no page for a new motor");
});
test("only who may move parts finds the way to a swap, and everybody has one main button", () => {
  const { organisationId } = who;
  const phone = (rights, one = part) =>
    show(screen("PhoneBatteryScreen"), { part: one, now, may: rights, organisationId });
  const mains = ({ html }) => (html.match(/a-button-main/g) ?? []).length;
  assert.ok(!phone(["READ", "EVIDENCE_ADD"]).text.includes("Swap it"));
  assert.deepEqual([phone(may), phone(["READ", "EVIDENCE_ADD"]), phone(["READ"])].map(mains), [1, 1, 0]);
  const away = {
    ...part,
    where: { state: "WITH_OTHER_ORGANISATION", holder: { id: "2", name: "Shop" }, since: now },
  };
  assert.ok(!phone(may, away).text.includes("into a drone"), "it is not here");
  const recycled = sample.spare({
    latestDecision: { ...sample.decisions[0], route: "RECYCLE", outcomes: [] },
  });
  assert.match(phone(may, recycled).text, /Decided on 18 December: recycle/);
});

// The way to all of it

test("on a phone the camera lies under the thumb, and there is a way out", () => {
  const { Frame } = load("ui/layout.tsx");
  const { html } = show(Frame, { who, active: "parts", children: "" });
  const bar = html.slice(html.indexOf('class="a-bar"'));
  assert.match(bar, /href="\/scan"/);
  // Whoever signs in on a phone has to be able to sign out there.
  for (const way of [
    'action="/auth/signout"',
    'href="/settings/account"',
    'popover="auto"',
    'href="/reports"',
  ])
    assert.ok(bar.includes(way), way);
  const css = fs.readFileSync(path.join(frontend, "src/ui/ui.css"), "utf8");
  assert.match(css, /@media \(max-width: 880px\) \{[^@]*\.a-bar \{[^}]*position: sticky;[^}]*display: flex;/);
});

// Not sent yet

test("the page about what waits says why, what AERIS did not take, and never throws anything away by itself", () => {
  const view = (more) =>
    show(load("screens/WaitingScreen.tsx").WaitingView, {
      ...{ looked: true, mine: sample.waiting, others: [], why: "signal", going: false, now, ...more },
    }).text;
  assert.match(view(), /^ ?No signal here/);
  assert.match(view(), /Three things are waiting/);
  assert.match(view(), /Today at 11:32/);
  assert.match(view(), /21 December at 16:59/);
  assert.match(view({ why: "signIn" }), /You are signed out Sign in again/);
  const no = view({ mine: sample.refusedOnes });
  assert.ok(no.includes("AERIS says no") && no.includes("Look again") && no.includes("Throw it away"));
  assert.match(view({ mine: [] }), /^ ?On this phone Everything has gone out/);
  assert.match(
    view({ mine: [], others: sample.waiting.slice(0, 1) }),
    /Something of somebody else waits here/,
  );
  assert.doesNotMatch(view({ mine: [], looked: false }), /gone out/, "nobody has looked yet");
});
test("a browser may send tests and swaps, and nothing else", () => {
  const { read, statusOf } = load("server/send.ts");
  const good = {
    ...{ kind: "swap", key: sample.id(1), organisation: sample.id(2), person: "abc", fileIds: [] },
    to: { drone: drone.id, slot: slot.code, seen: "12" },
    content: { partId: null },
  };
  assert.deepEqual(read(good), good);
  const test = { ...good, kind: "test", to: { part: part.id }, fileIds: [sample.id(3)] };
  assert.deepEqual(read(test), test);
  for (const wrong of [
    ...[null, [], "x", { ...good, kind: "constructor" }, { ...good, kind: "delete" }],
    ...[
      { ...good, key: "1" },
      { ...good, organisation: "" },
      { ...good, person: "" },
      { ...good, content: [] },
    ],
    ...[
      { ...good, to: { ...good.to, drone: "../me" } },
      { ...good, to: { ...good.to, seen: "1; x" } },
    ],
    ...[
      { ...test, to: {} },
      { ...test, fileIds: ["../x"] },
      { ...test, fileIds: Array(11).fill(sample.id(3)) },
    ],
  ])
    assert.equal(read(wrong), null, JSON.stringify(wrong));
  const status = (code) => statusOf({ ok: false, code });
  assert.deepEqual(
    [statusOf({ ok: true, value: 1 }), ...["SIGN_IN_REQUIRED", "UNEXPECTED", "VERSION_CHANGED"].map(status)],
    [200, 401, 502, 422],
  );
});
