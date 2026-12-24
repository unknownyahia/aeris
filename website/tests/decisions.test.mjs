import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frontend, load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const facts = load("screens/decision-facts.ts");
const { who, now, may, part, model } = sample;
const screen = (name) => load(`screens/${name}.tsx`)[name];
const nothing = async () => ({ ok: true, value: null });
const [recycle, , repair] = sample.decisions;

// The rules

test("only the owner decides, and not about a battery that is out of use", () => {
  const here = who.organisationId;
  assert.equal(facts.mayDecide(part, here, ["DECIDE"]), true);
  assert.equal(facts.mayDecide(part, here, ["READ", "EVIDENCE_ADD"]), false);
  assert.equal(facts.mayDecide({ ...part, retiredAt: now }, here, ["DECIDE"]), false);
  assert.equal(facts.mayDecide({ ...part, owner: { id: "x", name: "Shop" } }, here, ["DECIDE"]), false);
});
test("the last word about a decision counts, and what nobody did says nothing", () => {
  const how = (...all) => facts.how(all.map((outcome) => ({ outcome })));
  assert.equal(how(), "open");
  assert.equal(how("AS_EXPECTED", "FAILED_IN_USE"), "worse");
  assert.equal(how("WORSE", "BETTER"), "better");
  assert.equal(how("NOT_CARRIED_OUT"), "open");
});
test("money is read the way people write it, and nothing is guessed", () => {
  for (const [typed, value] of [
    ["4800", 4800],
    ["4,800", 4800],
    [" 1,234,567.50 ", 1234567.5],
    ["-1,150", -1150],
    ["−1,150", -1150],
    ["12.5", 12.5],
    ["12,50", 12.5],
    ["0", 0],
  ])
    assert.equal(facts.moneyOf(typed), value, typed);
  for (const typed of ["", "a lot", "1.234", "12,3456", "1,23,456", "1.234,50", "4800 QAR", "--5"])
    assert.equal(facts.moneyOf(typed), null, typed);
});
test("the numbers of a year count what somebody has looked back at", () => {
  assert.deepEqual(facts.judged(sample.yearInNumbers.routes), { all: 14, well: 9, judged: 11, open: 3 });
  assert.deepEqual(facts.judged([]), { all: 0, well: 0, judged: 0, open: 0 });
});

// The work queue

const queue = (more = {}) => show(screen("WorkQueueScreen"), { who, now, work: sample.work, ...more });
test("what I can solve stands first with a button, and the rest says who does it", () => {
  const { text, html } = queue();
  const [mine, others] = text.split("For colleagues");
  assert.equal((mine.match(/Add a test|Compare them|Answer|Decide now|Decide /g) ?? []).length, who.toDos);
  assert.ok(
    others.includes("Sami Haddad does this.") && others.includes("Somebody who corrects tests does this."),
  );
  assert.ok(!others.includes("Add a test") && !others.includes("Find the cause"));
  // Everything that is mine can be given to somebody, or put aside.
  for (const item of sample.work.items)
    assert.equal(html.includes(`/work/${item.id}"`), item.mine, item.kind);
});
test("the first to-do shows what is left only when that matters", () => {
  const [weak, , , , twice] = sample.work.items;
  const first = (item) => queue({ work: { ...sample.work, items: [{ ...item, health: weak.health }] } });
  assert.ok(first(weak).html.includes("a-caliper") && first(weak).text.includes("See its tests"));
  const { html, text } = first(twice);
  assert.ok(!html.includes("a-caliper") && text.includes("Two batteries carry the same number"));
  assert.ok(
    first(sample.slipItem).text.includes("Find the cause"),
    "one without a battery can stand first too",
  );
});
test("when a test is wrong, the queue asks whether the decision is still right", () => {
  const { sentence } = load("screens/WorkQueueScreen.tsx");
  const item = {
    ...sample.work.items[0],
    decision: { id: sample.id(1), route: "RECYCLE", decidedAt: "2026-12-10T08:00:00Z" },
  };
  assert.deepEqual(sentence({ ...item, health: sample.health(38.2, "2026-12-20") }, now), {
    title: "Is “Recycle it” still right?",
    why: "That was decided on 10 December. Now 93% is left. It flies in AX-08.",
  });
  assert.match(sentence({ ...item, health: null }, now).why, /Its test does not count any more/);
});
test("what has to come out of a drone says why, and leads to the swap in that place", () => {
  const { sentence, solveAt } = load("screens/WorkQueueScreen.tsx");
  const item = sample.work.items.find(({ kind }) => kind === "TAKE_OUT");
  assert.deepEqual(sentence(item, now), {
    title: "It has to come out of AX-04",
    why: "Decision of 14 December: reuse elsewhere. Until it is out, the drone still flies with it.",
  });
  assert.equal(solveAt(item), `/drones/${item.where.drone.id}/swap?slot=BATTERY_PRIMARY`);
  // It stands in the fleet too, and whoever may not swap gets to the battery and not to a closed door.
  const { items, ...list } = sample.fleet.list;
  const drone = {
    ...items[3],
    openWork: 1,
    nextWork: { id: item.id, kind: "TAKE_OUT", partId: item.part.id },
  };
  const fleet = (may) =>
    show(screen("FleetScreen"), {
      ...sample.fleet,
      who,
      now,
      may,
      filter: {},
      list: { ...list, items: [drone] },
    });
  assert.ok(fleet(["READ", "PART_CHANGE"]).html.includes(`/drones/${drone.id}/swap`));
  const reader = fleet(["READ"]);
  assert.ok(reader.text.includes("Has to come out") && !reader.html.includes("/swap"));
});
test("a new customer reads what to do, and not only that nothing is due", () => {
  const empty = { ...sample.work, items: [], later: [] };
  const nobody = { ...who, toDos: 0, preview: false };
  const first = {
    drones: true,
    batteries: false,
    inside: false,
    tester: false,
    protocol: false,
    test: false,
  };
  const page = (more) => queue({ who: nobody, work: empty, first, invites: true, ...more });
  const { text, html } = page();
  assert.ok(text.includes("Welcome, Noor") && !text.includes("Nothing needs you"));
  assert.ok(text.includes("Five steps, and you see how much is left in your first battery."));
  assert.ok(!html.includes('href="/drones/new"'), "that one is done");
  const mains = [...html.matchAll(/<a[^>]*a-button-main[^>]*>/g)].map((m) => m[0]);
  assert.ok(mains.length === 1 && mains[0].includes('href="/parts/new"'), "the next step stands out");
  assert.ok(html.includes('href="/settings/people"') && !page({ invites: false }).text.includes("Invite"));
  // As soon as there are to-dos, they come first, and the steps stay until the first result.
  const later = page({ who, work: sample.work });
  assert.ok(later.text.startsWith(queue().text.slice(0, 60)) && later.text.includes("The first steps"));
  assert.doesNotMatch(later.html, /<a[^>]*a-button-main/, "the first to-do stands out, and not a step");
  assert.ok(!queue().text.includes("The first steps"));
  // A workshop repairs batteries of others.
  assert.ok(!page({ first: { batteries: false, tester: false, test: false } }).text.includes("Your drones"));
});
test("the first steps end with the first result, and cost a busy organisation nothing", async () => {
  const { firstSteps } = load("server/first-steps.ts");
  const none = { all: 0, good: 0, worn: 0, weak: 0, none: 0 };
  const answers = (counts, kind) => {
    const asked = [];
    const api = {
      GET: async (path, { params } = {}) => {
        const where = params?.query?.where;
        asked.push(where ? `${path} ${where}` : path);
        const data = {
          "/parts": { items: [], next: null, counts: where ? none : counts },
          "/drones": { items: [], next: null, counts: { ...none, all: 2 }, withWork: 0 },
          "/sources": { items: [sample.source] },
          "/test-protocols": { items: [{ ...sample.protocols[0], status: "DRAFT" }] },
        }[path];
        return { data, response: new Response(null, { status: 200 }) };
      },
    };
    const me = { ...sample.me, organisation: { ...sample.me.organisation, kind } };
    return { asked, here: { api, me, may } };
  };
  // Somebody has added a test, and nobody has signed the protocol: there is a to-do, and still no result.
  const quiet = { ...sample.work, items: [{ ...sample.work.items[6], health: null }] };
  const begins = answers({ ...none, all: 3, none: 3 }, "OPERATOR");
  assert.deepEqual(await firstSteps(begins.here, quiet), {
    ...{ drones: true, batteries: true, inside: false, tester: true, protocol: false, test: false },
  });
  const works = answers({ ...none, all: 3, good: 1, none: 2 }, "OPERATOR");
  assert.equal(await firstSteps(works.here, quiet), undefined);
  assert.deepEqual(works.asked, ["/parts"], "one question, when the queue shows no result");
  const busy = answers(none, "OPERATOR");
  assert.equal(await firstSteps(busy.here, sample.work), undefined);
  assert.equal(await firstSteps({ ...busy.here, may: ["READ", "EVIDENCE_ADD"] }, quiet), undefined);
  assert.deepEqual(busy.asked, []);
});
test("a long list goes on, and comes back", () => {
  const { text, html } = queue({ work: { ...sample.work, next: "a b" }, later: true });
  assert.ok(
    text.includes("The list goes on") && html.includes('href="/?from=a%20b"') && html.includes('href="/"'),
  );
  assert.ok(!text.includes("Then these"));
  assert.ok(!queue().html.includes("?from="));
});
test("a to-do is given to somebody who can solve it, and a question cannot be put aside", () => {
  const props = { who, now, solvers: sample.solvers, mayChange: true, change: nothing };
  const some = show(screen("ToDoScreen"), { ...props, item: sample.work.items[1] });
  assert.ok(some.html.includes(">Layla Mansour, technician<") && some.text.includes("Put it aside"));
  const slip = show(screen("ToDoScreen"), { ...props, item: sample.slipItem });
  assert.ok(slip.text.includes("so it cannot be put aside") && !slip.html.includes("dismissReason"));
  const read = show(screen("ToDoScreen"), { ...props, item: sample.work.items[1], mayChange: false });
  assert.ok(!read.html.includes("<form id") && !read.html.includes("dismissReason"));
  assert.ok(read.text.includes("Somebody who may decide does this."));
});

// Decide, and look back

test("before somebody decides, the doubts and the earlier decisions stand next to the facts", () => {
  const props = { who, now, model, tests: sample.weakTests, results: sample.weakResults, save: nothing };
  const doubted = { ...sample.weakPart, findings: sample.doubtedPart.findings };
  const { text, html } = show(screen("DecideScreen"), { ...props, part: doubted, alike: sample.decisions });
  assert.ok(text.includes("What could speak against it") && !text.includes("What supports it"));
  assert.ok(text.includes("with 51 to 61% left"));
  assert.ok(text.includes("“The new connector failed after three weeks.”"));
  assert.ok(html.includes(`href="/decisions/${sample.failedDecision.id}"`));
  assert.ok(html.includes('aria-label="BAT-0076: worse"'));
  assert.ok(!/recommend|suggest|should/i.test(text), "AERIS suggests nothing");
  const first = show(screen("DecideScreen"), { ...props, part: sample.weakPart, alike: [] });
  assert.ok(first.text.includes("Nobody here has looked back at a decision about such a battery yet"));
});
test("every other possibility can be named, and also that there was none", () => {
  const { html } = show(load("screens/DecideForm.tsx").DecideForm, { save: nothing, assessmentId: null });
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 8);
  assert.equal((html.match(/type="radio"/g) ?? []).length, 7);
});
const read = (decision, more = {}) =>
  show(screen("DecisionScreen"), {
    who,
    now,
    decision,
    mayDecide: true,
    maySpeak: true,
    write: nothing,
    ...more,
  });
test("a decision says why, why not something else, what was known, how it went and who disagreed", () => {
  const { text } = read(sample.failedDecision);
  for (const words of [
    "“One bad connector.”",
    "It is still strong enough to fly.",
    "Every condition of the method was met",
    "Worse, failed in use The new connector failed after three weeks. Cost: QAR 1,150 Noor Al-Ali, 9 August",
    "“The plug got hot. A new one will not last.” Would have chosen: reuse elsewhere Sami Haddad, 15 July",
  ])
    assert.ok(text.includes(words), words);
  assert.ok(text.indexOf("Worse, failed in use") < text.indexOf("As expected"), "the last word first");
});
test("a decision tells apart: nobody was asked, and nothing else was possible", () => {
  assert.ok(read({ ...recycle, others: null }).text.includes("Nobody was asked when this was decided."));
  assert.ok(read({ ...recycle, others: [] }).text.includes("Nothing else was possible"));
});
test("a decision that was replaced stays, and nobody looks back at it any more", () => {
  const { text, html } = read({ ...repair, replacedBy: sample.id(914) });
  assert.ok(text.includes("A newer decision counts") && html.includes(`/decisions/${sample.id(914)}`));
  assert.ok(!html.includes("/outcome"));
});
test("whoever buys a battery reads the reason, and learns that the rest stays with the seller", () => {
  const { text, html } = read(sample.sellersDecision);
  assert.ok(text.includes("Gulf Solar Storage decided this on 3 June."));
  assert.ok(text.includes("stay with Gulf Solar Storage"));
  assert.ok(!text.includes("I see it differently") && !html.includes("/outcome"));
  assert.ok(!text.includes("Nobody was asked"), "the buyer cannot know that");
});
test("people see only the buttons around a decision that they may use", () => {
  const { text, html } = read(repair, { mayDecide: false, maySpeak: false });
  assert.ok(!html.includes("/outcome") && !text.includes("I see it differently"));
});

// Learning from slips, and the numbers

test("a slip asks for its cause and for a change, and not for somebody to blame", () => {
  const ask = (lesson, mayAnswer = true) =>
    show(screen("LessonScreen"), { who, now, lesson, mayAnswer, save: nothing });
  const { text } = ask(sample.openLesson);
  assert.ok(text.includes("Three tests, one slip") && text.includes("all with Bench 2"));
  assert.ok(text.includes("Look for the cause, not for the person."));
  assert.ok(ask(sample.lessonAgain).text.includes("“A note on the bench says: divide by 1,000.”"));
  const done = ask(sample.answeredLesson);
  assert.ok(
    done.text.includes("Noor Al-Ali answered this on 3 November.") && !done.html.includes("<textarea"),
  );
  assert.ok(ask(sample.openLesson, false).text.includes("Nobody has answered yet"));
});
const report = (more = {}) =>
  show(screen("ReportsScreen"), {
    ...{ who, now, may, numbers: sample.yearInNumbers, decisions: sample.decisions },
    lessons: [sample.openLesson, sample.answeredLesson],
    ...more,
  });
test("the reports count only what can be judged, and say how many tests were wrong", () => {
  const { text, html } = report();
  assert.ok(text.includes("Nine of eleven decisions turned out well"));
  assert.ok(text.includes("People made 14 decisions in 2026. Three are too fresh to judge."));
  assert.ok(text.includes("Six tests of 131 had to be corrected or taken back."));
  assert.ok(html.includes('aria-label="3 as expected, 1 better, 1 not known yet"'));
  assert.ok(html.includes('href="/reports?year=2025"'));
  assert.ok(
    text.includes("Nobody has found the cause yet") && text.includes("Only one battery lies on the bench"),
  );
});
test("the reports of hundreds of decisions show numbers instead of boxes", () => {
  const { text } = report({ numbers: sample.largeYear });
  assert.ok(text.includes("132 as expected 12 better 9 worse 33 not known yet"));
});
test("a year without decisions says so, and offers nothing to take that is not allowed", () => {
  const empty = { ...sample.yearInNumbers, firstYear: null, routes: [], reasons: [] };
  const tests = { added: 0, corrected: 0, takenBack: 0, files: 0 };
  const props = { numbers: { ...empty, tests }, decisions: [], lessons: [], may: ["READ"] };
  const { text, html } = report(props);
  assert.ok(text.includes("No decisions yet") && text.includes("No tests in 2026."));
  assert.ok(text.includes("When the same slip happens three times") && !html.includes("decisions.csv"));
  assert.ok(!html.includes("?year="), "no other year to look at");
});

// Forms

test("after a form is saved, the good news comes into view", () => {
  const folder = path.join(frontend, "src/screens");
  const hidden = fs
    .readdirSync(folder)
    .filter((file) => file.endsWith(".tsx"))
    .filter((file) => {
      const code = fs.readFileSync(path.join(folder, file), "utf8");
      // A page for the phone is replaced as a whole. Everything else must bring its message into view.
      return code.includes("useSave(") && code.includes("<Done") && !code.includes("<PhonePage");
    });
  assert.deepEqual(hidden, [], "use <Saved>, because a long form is suddenly a short page");
  assert.match(fs.readFileSync(path.join(frontend, "src/ui/saved.tsx"), "utf8"), /scrollIntoView/);
});
