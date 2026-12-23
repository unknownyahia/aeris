// What a technician saves without a signal: kept in the browser, sent later, and stored once.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const { Outbox } = load("ui/outbox.ts");
const swap = {
  ...{ kind: "swap", icon: "swap", title: "BAT-0144 into AX-07", page: "/x", about: "swap AX-07" },
  ...{ to: {}, content: {} },
};
const soon = () => new Promise((done) => setTimeout(done, 5));

/** The browser's shelves, and an AERIS that answers what the test wants. */
function phone({ answers = [], files = [], kept = new Map(), typed = new Map() } = {}) {
  const [asked, brought] = [[], []];
  const shelf = (kept) => ({
    all: async () => [...kept.values()].map((one) => structuredClone(one)),
    get: async (key) => kept.get(key),
    put: async (key, value) => (kept.set(key, structuredClone(value)), true),
    remove: async (key) => void kept.delete(key),
    clear: async () => kept.clear(),
  });
  const next = (list, otherwise) => {
    const answer = list.length ? list.shift() : otherwise;
    return typeof answer === "function" ? answer() : answer;
  };
  const box = new Outbox(
    shelf(kept),
    shelf(typed),
    async (one, fileIds) => (asked.push({ ...one, fileIds }), next(answers, { ok: true, value: "done" })),
    async (organisation, file) => (
      brought.push(file.name),
      next(files, { ok: true, value: { id: `id of ${file.name}`, name: file.name, state: "CLEAN" } })
    ),
  );
  return { box, asked, brought, kept, typed, answers };
}
/** Saves something, and gives the answer or "waits" as soon as one of them is there. */
async function save({ box }, parcel = swap) {
  let state = "nothing yet";
  const { answer, leave } = box.give(parcel, "doha", () => (state = "waits"));
  void answer.then((said) => (state = said));
  await soon();
  return { says: () => state, leave };
}
const [no, yes] = [
  { ok: false, code: "VERSION_CHANGED" },
  { ok: true, value: "done" },
];

test("with a signal it goes out at once, and the browser keeps nothing", async () => {
  const one = phone();
  await one.box.start("sami");
  const { says } = await save(one);
  assert.deepEqual(says(), yes);
  assert.equal(one.kept.size, 0);
  assert.equal(one.asked[0].person, "sami");
  assert.deepEqual(one.box.state.mine, []);
});

test("without a signal it waits, and every try carries the same key, so it is stored once", async () => {
  const one = phone({ answers: ["signal", "signal"] });
  await one.box.start("sami");
  const { says } = await save(one);
  assert.equal(says(), "waits");
  assert.equal(one.box.state.why, "signal");
  assert.equal(one.kept.size, 1, "also when the browser is closed now");
  await one.box.go();
  assert.equal(says(), "waits");
  await one.box.go();
  await soon();
  assert.deepEqual(says(), yes, "the form that waits gets the answer");
  assert.equal(new Set(one.asked.map((a) => a.key)).size, 1);
  assert.equal(one.asked.length, 3);
  assert.equal(one.box.state.sent, null, "the form says it, so nothing else does");
  clearTimeout(one.box.timer);
});

test("a browser that was closed sends it when somebody opens AERIS again, and says so", async () => {
  const before = phone({ answers: ["signal"] });
  await before.box.start("sami");
  await save(before);
  clearTimeout(before.box.timer);
  const after = phone({ kept: before.kept });
  await after.box.start("sami");
  assert.equal(after.box.state.sent.title, "BAT-0144 into AX-07");
  assert.equal(after.kept.size, 0);
});

test("what somebody else has written on this phone waits for that person", async () => {
  const before = phone({ answers: ["signal"] });
  await before.box.start("sami");
  await save(before);
  clearTimeout(before.box.timer);
  const after = phone({ kept: before.kept });
  await after.box.start("noor");
  assert.equal(after.asked.length, 0, "it never goes out under another name");
  assert.deepEqual([after.box.state.mine.length, after.box.state.others.length], [0, 1]);
  await after.box.start("sami");
  assert.equal(after.asked.length, 1);
});

test("whoever signs out takes along the own things, and leaves those of somebody else", async () => {
  const first = phone({ answers: ["signal"] });
  await first.box.start("sami");
  await save(first);
  clearTimeout(first.box.timer);
  const second = phone({ kept: first.kept, typed: new Map([["test noor", {}]]), answers: ["signal"] });
  await second.box.start("noor");
  await save(second);
  await second.box.leave();
  assert.deepEqual(
    [...second.kept.values()].map((one) => one.person),
    ["sami"],
  );
  assert.equal(second.typed.size, 0);
});

test("a no goes back to the form. Without a form, it stays until a person has looked", async () => {
  const one = phone({ answers: [no] });
  await one.box.start("sami");
  const { says } = await save(one);
  assert.deepEqual(says(), no);
  assert.equal(one.kept.size, 0, "what was typed is still in the form");

  const later = phone({ answers: ["signal", no] });
  await later.box.start("sami");
  const { leave } = await save(later);
  leave(); // the person has gone on to another page
  await later.box.go();
  const [left] = later.box.state.mine;
  assert.equal(left.no.code, "VERSION_CHANGED");
  await later.box.go();
  assert.equal(later.asked.length, 2, "nobody asks the same again and again");
  await later.box.drop(left.key);
  assert.equal(later.kept.size, 0);
  clearTimeout(later.box.timer);
});

test("what stood in the form goes along with the test, and comes back when AERIS says no", async () => {
  const [about, value] = ["test sami BAT-0142", { capacity: "34.0" }];
  const parcel = { ...swap, kind: "test", about, typed: value };
  const one = phone({ answers: ["signal", no], typed: new Map([[about, { at: 1, value }]]) });
  await one.box.start("sami");
  const { leave } = await save(one, parcel);
  assert.equal(one.typed.size, 0, "whoever opens the form again does not write the same test twice");
  leave(); // the browser is closed
  await one.box.go();
  assert.deepEqual(one.typed.get(about).value, value, "now somebody has to correct it");

  one.answers.push(yes);
  await save(one, parcel);
  assert.deepEqual(one.box.state.mine, [], "the corrected one takes the place of the first");
  assert.deepEqual([one.kept.size, one.typed.size], [0, 0]);
  clearTimeout(one.box.timer);
});

test("the oldest goes first, and trouble with one does not hold up the others", async () => {
  const one = phone({ answers: ["signal"] });
  await one.box.start("sami");
  await save(one, { ...swap, title: "first" });
  one.answers.push("trouble", yes);
  await save(one, { ...swap, title: "second" });
  assert.deepEqual(
    one.asked.map((a) => a.title),
    ["first", "first", "second"],
  );
  assert.deepEqual(
    one.box.state.mine.map((a) => a.title),
    ["first"],
  );
  clearTimeout(one.box.timer);
});

test("a photo that has arrived is not sent again", async () => {
  const photo = new File(["x"], "dent.jpg");
  const one = phone({ answers: ["signal"], files: ["signal"] });
  await one.box.start("sami");
  await save(one, {
    ...swap,
    kind: "test",
    files: [
      { name: "old.pdf", id: "7" },
      { name: "dent.jpg", file: photo },
    ],
  });
  assert.equal(one.asked.length, 0, "without its photo, the test does not go");
  await one.box.go(); // the photo arrives, and then the signal is gone again
  await one.box.go();
  assert.deepEqual(one.brought, ["dent.jpg", "dent.jpg"]);
  assert.deepEqual(one.asked.at(-1).fileIds, ["7", "id of dent.jpg"]);
  assert.equal(one.kept.size, 0);
  clearTimeout(one.box.timer);
});

test("a photo with a virus stops the test, and the form says which field", async () => {
  const one = phone({ files: [{ ok: true, value: { id: "9", name: "x.pdf", state: "BLOCKED" } }] });
  await one.box.start("sami");
  const { says } = await save(one, { ...swap, files: [{ name: "x.pdf", file: new File(["x"], "x.pdf") }] });
  assert.deepEqual(says(), { ok: false, code: "FILE_BLOCKED", field: "files" });
});

test("a private window keeps nothing, and everything works as long as the page is open", async () => {
  const one = phone({ answers: ["signal"] });
  one.box.shelf.put = async () => false;
  one.box.shelf.all = async () => [];
  await one.box.start("sami");
  const { says } = await save(one);
  await one.box.start("sami");
  await soon();
  assert.deepEqual(says(), yes);
  clearTimeout(one.box.timer);
});
