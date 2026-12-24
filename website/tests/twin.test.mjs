// A drone in space, and a drone that flies: where it is, what the line says, and what the pilot orders.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frontend, load, show } from "./load.mjs";

const read = (file) => fs.readFileSync(path.join(frontend, "..", file), "utf8");
const legOf = load("twin/leg.ts");
const { placeAt, chargeAt, pointsOf, ServerClock } = legOf;
const sample = load("screens/samples.ts");
const { who, may, now, drone, flights } = sample;
const near = (is, should, why) => assert.ok(Math.abs(is - should) < 1e-5, `${why}: ${is}, not ${should}`);

// Where the drone is

test("the browser and the backend work out the same place from the same leg", () => {
  const examples = JSON.parse(read("docs/api/legs.json"));
  assert.ok(examples.length >= 10);
  for (const { says, leg, moments } of examples)
    for (const { at, place, charge } of moments) {
      const found = placeAt(leg, Date.parse(at));
      for (const [name, value] of Object.entries(place))
        near(found[name], value, `${says}, ${name} at ${at}`);
      near(chargeAt(leg, Date.parse(at)), charge, `${says}, charge at ${at}`);
    }
});
test("the limits are those of the backend", () => {
  const java = read("backend/src/main/java/aeris/flight/domain/Autopilot.java");
  const field = read("backend/src/main/java/aeris/flight/api/Leg.java");
  const limit = (text, name) => Number(text.match(new RegExp(`${name} = ([\\d.]+)`))[1]);
  assert.deepEqual(
    [legOf.chargeLimit, legOf.chargeEmpty, legOf.edge, legOf.top],
    [limit(java, "LOW"), limit(java, "EMPTY"), limit(field, "EDGE"), limit(field, "TOP")],
  );
  // The pilot says every now and then that the stick is still pushed, long before the silence is too long.
  const reminder = Number(read("website/src/twin/radio.ts").match(/reminder = (\d+)/)[1]);
  assert.ok(reminder * 2 < limit(java, "SILENCE") * 1000, "one lost order must not stop the drone");
});
test("a straight way needs two points, and a curve one for every five degrees", () => {
  const leg = (motion, seconds) => ({
    ...{ number: 2, doing: "STEERED", why: null, since: now, charge: 90, drain: 0.1 },
    until: new Date(Date.parse(now) + seconds * 1000).toISOString(),
    place: { east: 0, north: 0, height: 2, heading: 0 },
    motion: { forward: 0, sideways: 0, up: 0, turn: 0, ...motion },
  });
  const end = Date.parse(now) + 60_000;
  assert.equal(pointsOf(leg({ forward: 5 }, 3), end).length, 2);
  assert.equal(pointsOf(leg({ forward: 5, turn: 60 }, 3), end).length, 37);
  assert.equal(pointsOf(leg({ turn: 60 }, 3), end).length, 2, "it turns on the spot");
  const [first, last] = pointsOf(leg({ forward: 5 }, 3), end);
  assert.deepEqual([first.north, last.north], [0, 15], "it ends where the leg ends");
});
test("the clock follows the message that took the shortest way", () => {
  let own = 1_000_000;
  const clock = new ServerClock(() => own);
  const at = (server) => new Date(server).toISOString();
  clock.hear(at(5_000_000)); // left at 5,000,000 and arrived at once
  own += 1000;
  clock.hear(at(5_000_600)); // this one took 400 ms
  assert.equal(clock.now(), 5_001_000);
  clock.hear(at(5_001_050)); // and this one was faster than the first
  assert.equal(clock.now(), 5_001_050);
});

test("a slow computer shows fewer pictures, and is ready at the same moment", () => {
  const { stepTo, nearer } = load("twin/time.ts");
  for (const pictures of [60, 24, 5]) {
    let [last, shown, value] = [null, 0, 0];
    for (let time = 5000; time <= 7000; time += 1000 / pictures) {
      const seconds = stepTo(time, last);
      shown += seconds;
      value = nearer(value, 1, seconds, 0.4);
      last = time;
    }
    assert.ok(Math.abs(shown - 2) < 0.03, `${pictures} pictures a second show ${shown} seconds instead of 2`);
    assert.ok(Math.abs(value - (1 - Math.exp(-5))) < 0.002);
  }
  assert.equal(stepTo(900_000, 1000), 0.25, "whoever comes back after a quarter of an hour sees no jump");
});

// What the line says

const { withLeg, withFlight, listen } = load("twin/live.ts");
const news = (number, more = {}) => ({
  ...{ now, flightId: "f1", pilot: null },
  leg: { ...flights.air.leg, number, ...more },
});
test("a leg that comes twice counts once, and a new flight begins with a new way", () => {
  const start = { ...flights.ground, flightId: null };
  const one = withLeg(start, news(1));
  const two = withLeg(withLeg(one, news(2)), news(2));
  assert.deepEqual([two.path.map((leg) => leg.number), two.leg.number, two.flightId], [[1, 2], 2, "f1"]);
  assert.equal(withLeg(two, news(1)), two, "an old one changes nothing");
  assert.deepEqual(withLeg(two, { ...news(1), flightId: "f2" }).path.length, 1);
});
test("after a break the page keeps the beginning that the backend leaves out", () => {
  const legs = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => news(from + i).leg);
  const seen = { ...flights.air, flightId: "f1", path: legs(1, 6), leg: news(6).leg };
  const said = { ...flights.air, flightId: "f1", path: legs(4, 8), leg: news(8).leg };
  const numbers = (flight) => flight.path.map((leg) => leg.number);
  assert.deepEqual(numbers(withFlight(seen, said)), [1, 2, 3, 4, 5, 6, 7, 8]);
  // An order was faster than the line.
  const late = { ...said, path: legs(4, 5), leg: news(5).leg };
  const both = withFlight(seen, late);
  assert.deepEqual([numbers(both), both.leg.number], [[1, 2, 3, 4, 5, 6], 6]);
  assert.equal(withFlight(seen, { ...said, flightId: "f2" }).flightId, "f2");
});
test("the line begins again by itself, rests while nobody looks, and says when it is broken", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const lines = [];
  class Line extends EventTarget {
    static CLOSED = 2;
    readyState = 1;
    constructor(address) {
      super();
      this.address = address;
      lines.push(this);
    }
    close() {
      this.readyState = 2;
    }
    say(name, data) {
      this.dispatchEvent(Object.assign(new Event(name), { data: JSON.stringify(data) }));
    }
  }
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  Object.assign(globalThis, { EventSource: Line, document: page });
  const heard = [];
  const stop = listen("d1", "o1", {
    flight: ({ code }) => heard.push(code),
    changed: () => heard.push("changed"),
    lost: (lost) => heard.push(lost ? "lost" : "fine"),
  });
  try {
    assert.equal(lines[0].address, "/drones/d1/live?organisation=o1");
    lines[0].say("flight", { code: "AX" });
    lines[0].say("changed", {});
    assert.deepEqual(heard.splice(0), ["fine", "AX", "changed"]);
    // It ends every two minutes. The browser asks again within a second, and nobody notices.
    lines[0].onerror();
    t.mock.timers.tick(1000);
    lines[0].say("flight", { code: "AX" });
    for (let i = 0; i < 6; i++) {
      t.mock.timers.tick(15_000);
      lines[0].say("here", {});
    }
    assert.deepEqual(heard.splice(0), ["fine", "AX", "changed"], "something may have happened in between");
    // A line that says nothing is broken, also when the browser has not noticed.
    t.mock.timers.tick(25_000);
    assert.deepEqual(heard.splice(0), ["lost"]);
    assert.deepEqual([lines.length, lines[0].readyState], [2, 2]);
    lines[1].say("flight", { code: "AX" });
    assert.deepEqual(heard.splice(0), ["fine", "AX", "changed"]);
    // Without a signal the page says so. After an answer that is no line, it asks again itself.
    lines[1].readyState = 2;
    lines[1].onerror();
    t.mock.timers.tick(4000);
    assert.deepEqual(heard.splice(0), ["lost"]);
    t.mock.timers.tick(1000);
    assert.equal(lines.length, 3);
    page.visibilityState = "hidden";
    page.dispatchEvent(new Event("visibilitychange"));
    assert.equal(lines[2].readyState, 2);
    t.mock.timers.tick(60_000);
    page.visibilityState = "visible";
    page.dispatchEvent(new Event("visibilitychange"));
    assert.equal(lines.length, 4, "one new line, and none while nobody looked");
  } finally {
    stop();
    delete globalThis.EventSource;
    delete globalThis.document;
  }
  assert.equal(lines[3].readyState, 2);
  t.mock.timers.tick(60_000);
  assert.equal(lines.length, 4, "and none after the page has gone");
});

// What the pilot orders

const { Radio, still } = load("twin/radio.ts");
/** A radio with a clock that the test moves, and answers that come when the test says so. */
function radio(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let time = 0;
  const open = [];
  const sent = [];
  const heard = [];
  const own = new Radio(
    (order) => {
      sent.push(order);
      return new Promise((done) => open.push(done));
    },
    (answer, order) => heard.push(`${order} ${answer.ok ? "yes" : answer.code}`),
    () => time,
  );
  const settle = () => new Promise((soon) => setImmediate(soon));
  return {
    ...{ own, sent, heard },
    answer: async (answer = { ok: true }) => (open.shift()(answer), settle()),
    pass: async (ms) => {
      time += ms;
      t.mock.timers.tick(ms);
      await settle();
    },
  };
}
const ahead = (forward) => ({ ...still, forward });
test("orders go one after the other, and only the newest one counts", async (t) => {
  const { own, sent, answer, pass } = radio(t);
  for (const far of [0.2, 0.4, 0.7]) own.steer(ahead(far));
  assert.deepEqual(
    sent.map((order) => order.forward),
    [0.2],
    "the others wait for the answer",
  );
  await answer();
  assert.equal(sent.length, 1, "and not faster than an eye can see");
  await pass(90);
  assert.deepEqual(
    sent.map((order) => order.forward),
    [0.2, 0.7],
  );
  await answer();
  // The stick stays where it is. AERIS hears that again before three seconds are over.
  await pass(1100);
  assert.equal(sent.length, 2);
  await pass(100);
  assert.equal(sent.length, 3);
  await answer();
  own.steer(still);
  await pass(90);
  assert.deepEqual(sent.at(-1), { order: "STEER", ...still }, "letting go is an order, too");
  await answer();
  await pass(60_000);
  assert.equal(sent.length, 4, "and then there is nothing to say");
});
test("Stop overtakes everything, and the stick has to go back to the middle first", async (t) => {
  const { own, sent, heard, answer, pass } = radio(t);
  own.steer(ahead(1));
  own.steer(ahead(0.5));
  void own.order("STOP");
  assert.deepEqual(
    sent.map((order) => order.order),
    ["STEER", "STOP"],
    "at once, and beside the other one",
  );
  await answer({ ok: false, code: "DRONE_CANNOT" }); // the order to steer came too late
  await answer();
  assert.deepEqual(heard, ["STOP yes"], "nobody needs to know that");
  own.steer(ahead(0.6));
  await pass(5000);
  assert.equal(sent.length, 2, "a hand that still holds the stick does not start it again");
  own.steer(still);
  own.steer(ahead(0.3));
  await pass(90);
  assert.equal(sent.at(-1).forward, 0.3);
});
test("after a no, the drone hears nothing until the stick has been let go", async (t) => {
  const { own, sent, heard, answer, pass } = radio(t);
  own.steer(ahead(1));
  await answer({ ok: false, code: "DRONE_CANNOT" });
  assert.deepEqual(heard, ["STEER DRONE_CANNOT"]);
  own.steer(ahead(0.9));
  await pass(5000);
  assert.equal(sent.length, 1);
});

// The page

const { FlightScreen } = load("screens/FlightScreen.tsx");
const fly = (flight, more = {}) => show(FlightScreen, { who, may, drone, flight, ...more });
const buttons = (html) =>
  [
    ...html
      .split("t-orders")[1]
      .split("</section>")[0]
      .matchAll(/<button[^>]*a-button[^>]*>(?:<svg.*?<\/svg>)?<span>([^<]*)/g),
  ].map((m) => m[1]);
test("only the pilot has the sticks, and everybody who may change parts can stop the drone", () => {
  const mine = fly(flights.air);
  assert.deepEqual(buttons(mine.html), ["Stop", "Land"]);
  assert.match(mine.text, /AX-07 Simulated You steer it\./);
  for (const name of [
    "Forward",
    "Back",
    "To the left",
    "To the right",
    "Up",
    "Down",
    "Turn left",
    "Turn right",
  ])
    assert.ok(mine.html.includes(`aria-label="${name}"`), name);
  const watching = fly(flights.watched);
  assert.deepEqual(buttons(watching.html), ["Stop", "Land"]);
  assert.ok(watching.text.includes("Sami Haddad flies it. You can stop it and let it land."));
  assert.ok(!watching.html.includes("t-stick"));
  const reading = fly(flights.watched, { may: ["READ"] });
  assert.deepEqual(buttons(reading.html), []);
  assert.ok(reading.text.includes("Sami Haddad flies it.") && !reading.text.includes("You can stop it"));
});
test("after a stop it goes on or lands, and with an empty battery it only lands", () => {
  assert.deepEqual(buttons(fly(flights.stopped).html), ["Go on", "Land"]);
  const low = fly(flights.low);
  assert.deepEqual(buttons(low.html), ["Land"]);
  assert.ok(low.text.includes("The battery is down to 20%, so it has stopped. Now it can only land."));
});
test("on the ground the page says what the battery does to the flight", () => {
  const { text, html } = fly(flights.ground);
  assert.ok(text.includes("BAT-0142 holds 83% of what it held when it was new, so it flies 83% as long."));
  assert.match(text, /100% 11 minutes 50% 4 minutes 25% 40 seconds/);
  assert.deepEqual(buttons(html), ["Take off"]);
  const untested = { ...flights.ground, batteries: [{ id: "x", code: "BAT-1", percent: null }] };
  assert.ok(fly(untested).text.includes("Nobody has tested BAT-1, so it flies as long as a new one."));
  const landed = fly(flights.landed);
  assert.match(landed.text, /It was in the air for 25 seconds and used 3\.0% of a full battery\./);
  assert.match(landed.html, /href="\/parts\/[^/"]+\/history"/);
  assert.deepEqual(buttons(landed.html), ["Take off again"]);
});
test("a real drone does not fly here, and the page says why", () => {
  const real = fly(flights.real);
  assert.ok(real.text.includes("Only drones with sample data fly here"));
  assert.deepEqual(buttons(real.html), []);
  const { DroneScreen } = load("screens/DroneScreen.tsx");
  const page = (more) =>
    show(DroneScreen, { ...{ who, now, may, drone }, history: [], integrity: sample.integrity, ...more })
      .text;
  assert.ok(page().includes("Fly it"));
  assert.ok(!page({ who: { ...who, sample: false } }).includes("Fly it"), "where the data is real");
  assert.ok(!page({ may: ["READ"] }).includes("Fly it"));
});
test("every state of a flight has a sentence", () => {
  const { text } = load("text/index.ts");
  const contract = read("docs/api/openapi.yaml");
  const leg = contract.slice(contract.indexOf("\n    Leg:"));
  const words = (name) =>
    leg
      .slice(leg.indexOf(`\n        ${name}:`))
      .match(/enum:\n((?:\s+- [A-Z_]+\n)+)/)[1]
      .match(/[A-Z_]{2,}/g);
  for (const doing of words("doing")) assert.ok(text.flight.doing[doing], doing);
  for (const why of words("why")) assert.ok(why === "PILOT" || text.flight.why[why], why);
});
