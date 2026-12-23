import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frontend, load, show } from "./load.mjs";

const { stateOf, percentOf, ruler } = load("ui/health.ts");
const format = load("ui/format.ts");
const ui = load("ui/index.ts");
const sample = load("screens/samples.ts");
const read = (file) => fs.readFileSync(path.join(frontend, "src", file), "utf8");

test("the word follows the rounded number", () => {
  assert.deepEqual([100, 80, 79.6, 79.4, 60, 59.5, 59.4, 0].map(stateOf), [
    "good",
    "good",
    "good",
    "worn",
    "worn",
    "worn",
    "weak",
    "weak",
  ]);
  assert.equal(stateOf(null), "none");
});
test("only a valid result has a number", () => {
  assert.equal(percentOf(sample.health(34)), 82.9);
  assert.equal(percentOf(sample.health(null)), null);
  assert.equal(percentOf({ ...sample.health(34), status: "FAILED" }), null);
  assert.equal(percentOf(undefined), null);
});
test("the ruler fits every size of battery", () => {
  for (const end of [0.8, 1.3, 2, 5, 7.4, 16, 22, 41, 100, 280]) {
    const { marks, numbers } = ruler(end);
    assert.ok(marks.length >= 8 && marks.length <= 51, `${end}: ${marks.length} marks`);
    assert.ok(numbers.length >= 3 && numbers.length <= 10, `${end}: ${numbers.length} numbers`);
    assert.equal(numbers[0].at, 0);
    assert.ok(numbers.every((n) => n.at < end));
  }
});
test("days are days in Qatar, and the year appears when it matters", () => {
  assert.equal(format.shortDay("2026-12-12T08:00:00Z", sample.now), "12 Dec");
  assert.equal(format.shortDay("2026-12-31T21:30:00Z", sample.now), "1 Jan");
  assert.equal(format.shortDay("2027-06-10", sample.now), "10 Jun");
  assert.equal(format.shortDay("2025-08-10T08:00:00Z", sample.now), "10 Aug 2025");
  assert.equal(format.longDay("2026-12-12T08:00:00Z"), "12 December 2026");
  assert.equal(format.daysBetween("2026-12-20T20:59:00Z", "2026-12-20T21:01:00Z"), 1);
  assert.equal(format.clock("2026-12-22T21:05:00Z"), "00:05");
  assert.deepEqual([0.02, 1.5, 59.6, 125, 3127.5].map(format.duration), [
    "1 min",
    "2 min",
    "1 h",
    "2 h 5 min",
    "52 h 8 min",
  ]);
});
test("each way to write a day or a number is made once, and only in one file", () => {
  const makes = ["app", "screens", "server", "ui"].flatMap((folder) =>
    fs
      .readdirSync(path.join(frontend, "src", folder), { recursive: true })
      .map((file) => path.join(folder, file))
      .filter((file) => /\.tsx?$/.test(file) && /new Intl\.(DateTime|Number)Format/.test(read(file))),
  );
  assert.deepEqual(makes, [path.join("ui", "format.ts")]);
  const real = Intl.DateTimeFormat;
  let made = 0;
  Intl.DateTimeFormat = class extends real {
    constructor(...how) {
      super(...how);
      made++;
    }
  };
  try {
    for (let day = 1; day <= 28; day++)
      format.shortDay(`2026-11-${String(day).padStart(2, "0")}T09:00:00Z`, "2026-12-23T09:00:00Z");
    assert.ok(made <= 4, `${made} formats for 28 days`);
  } finally {
    Intl.DateTimeFormat = real;
  }
});
test("a measured value has as many digits as its uncertainty", () => {
  const read = (...values) => format.measured(...values).both;
  assert.equal(read(34, 0.4), "34.0 ± 0.4");
  assert.equal(read(4.6, 0.05), "4.60 ± 0.05", "a small battery");
  assert.equal(read(4.6, 0.1), "4.6 ± 0.1");
  assert.equal(read(2.2, 0.004), "2.200 ± 0.004");
  assert.equal(read(41.26, 0.096), "41.3 ± 0.1");
  assert.deepEqual(format.measured(4.65), { value: "4.65", exact: null, both: "4.65 ± ?" });
  assert.equal(format.measured(34.05, 0).value, "34.1", "nobody said how exact it is");
  const small = { ...sample.health(34), ratedCapacityAh: 5, capacityAh: 4.6, capacityUncertaintyAh: 0.05 };
  assert.match(show(ui.Caliper, { health: small }).html, /4\.60 ± 0\.05 Ah/);
});
test("a caliper shows the value, its limits and its words", () => {
  const { html } = show(ui.Caliper, { health: sample.health(34) });
  assert.match(html, /aria-label="34\.0 plus or minus 0\.4 of 41 ampere-hours are left\. Good\."/);
  assert.match(html, /34\.0 ± 0\.4 Ah/);
  assert.match(html, /--at:82\.93%/);
});
test("nothing is drawn without a measurement", () => {
  assert.equal(show(ui.Caliper, { health: sample.health(null) }).html, "");
  assert.equal(show(ui.Caliper, { health: null }).html, "");
  assert.equal(show(ui.HealthBar, { health: null }).text, "Not tested");
  assert.equal(show(ui.HealthChip, { health: null }).text, "Not enough data");
});
test("the newest number never lies on the line", () => {
  const at = (days) => {
    const points = [
      ["2026-01-22", 95],
      ["2026-07-01", 88],
      [days, 88],
      ["2026-12-08", 82],
    ].map(([on, percent]) => ({ on: `${on}T09:00:00Z`, percent, uncertainty: 1 }));
    const { html } = show(ui.HealthOverTime, { points, now: "2026-12-22T09:00:00Z" });
    const point = Number(html.match(/<circle[^>]*cy="([\d.]+)" r="7\.5"/)[1]);
    return Number(html.match(/<text[^>]* y="([\d.]+)"[^>]*>82%/)[1]) - point;
  };
  assert.ok(at("2026-12-05") > 0, "a steep drop comes from above, so the number stands below");
  assert.ok(at("2026-09-01") < 0);
});
test("a simulated value says so", () => {
  assert.equal(show(ui.Source, { basis: "SIMULATED" }).text, "Simulated");
  assert.match(show(ui.Source, { basis: "SIMULATED" }).html, /a-simulated/);
  const madeUp = { ...sample.health(34), simulated: true };
  assert.equal(show(ui.HealthChip, { health: madeUp }).text, "Good Simulated");
  assert.equal(show(ui.HealthBar, { health: madeUp }).text, "83% Good simulated");
  assert.match(show(ui.HealthBar, { health: madeUp }).html, /a-health-made-up/, "not only with a word");
});
test("a message brings its own ground and its own words", () => {
  const rule = read("ui/ui.css").match(/\n\.a-message \{[^}]*\}/)[0];
  assert.match(rule, /background: var\(--tone-soft\);/);
  assert.match(rule, /\n {2}color: var\(--ink\);/);
});
test("a wrong input says what is wrong, also to a screen reader", () => {
  const { html } = show(ui.Field, { id: "ah", label: "Capacity", unit: "Ah", error: "Is that in mAh?" });
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /aria-describedby="ah-note"/);
  assert.match(html, /id="ah-note"[^>]*>Is that in mAh\?/);
});

// The colours
const coloursIn = (css) =>
  Object.fromEntries(
    [...css.matchAll(/--([\w-]+): (?:light-dark\((#\w{6}), (#\w{6})\)|(#\w{6}));/g)].map((m) => [
      m[1],
      [m[2] ?? m[4], m[3] ?? m[4]],
    ]),
  );
const [everywhere, onThePhone] = read("ui/tokens.css").split(".a-phone {");
const tokens = coloursIn(everywhere);
const light = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const pairs = [
  ["ink", "paper", 7],
  ["ink", "page", 7],
  ["ink", "page-2", 7],
  ["ink-2", "paper", 7],
  ["ink-2", "page", 5.5],
  ["ink-3", "paper", 4.5],
  ["ink-3", "page", 4.5],
  ["edge", "paper", 3],
  ["edge", "page", 3],
  ["on-field", "field", 10],
  ["on-field-2", "field", 7],
  ["on-field-2", "field-raised", 5.5],
  ["on-mark", "mark", 8],
  ["on-mark", "mark-on-field", 8],
  ["mark-on-field", "field", 6],
  ["good", "good-soft", 4.5],
  ["worn", "worn-soft", 4.5],
  ["weak", "weak-soft", 4.5],
  ["none", "none-soft", 4.5],
  ["sim", "sim-soft", 4.5],
  ["good", "paper", 4.5],
  ["worn", "paper", 4.5],
  ["weak", "paper", 4.5],
  ["good-fill", "paper", 3],
  ["weak-fill", "paper", 3],
  ["focus", "paper", 3],
  ["focus", "page", 3],
  ["example", "paper", 4.5],
];
function everyPair(colours, list) {
  for (const [a, b, least] of list)
    for (const night of [0, 1]) {
      assert.ok(colours[a] && colours[b], `${a} or ${b} is missing in tokens.css`);
      const value = contrast(colours[a][night], colours[b][night]);
      assert.ok(
        value >= least,
        `${a} on ${b}, ${night ? "night" : "day"}: ${value.toFixed(2)} instead of ${least}`,
      );
    }
}
test("every pair of colours has enough contrast, by day and by night", () => everyPair(tokens, pairs));
test("on a phone, nothing that sticks to the bottom of a page lies under the bar", () => {
  const css = fs.readFileSync(path.join(frontend, "src/screens/screens.css"), "utf8");
  const sticks = [...css.matchAll(/\{([^{}]*position: sticky;[^{}]*)\}/g)]
    .map(([, rules]) => /^\s*bottom: (.*);$/m.exec(rules)?.[1])
    .filter(Boolean);
  assert.ok(sticks.length);
  for (const bottom of sticks) assert.match(bottom, /var\(--bar, 0px\)/);
});

test("the question before signing out keeps its own buttons, wherever it stands", () => {
  const css = fs.readFileSync(path.join(frontend, "src/ui/ui.css"), "utf8");
  // The question stands inside the frame, so a rule for every button in there would reach into it.
  assert.deepEqual(css.match(/^\.a-(me|more) (button|a)\b.*$/gm), null);
});

test("a phone can be read in the sun: 7 to 1 for every word", () => {
  const grounds = ["paper", "page", "page-2"];
  const inks = ["ink", "ink-2", "ink-3"].flatMap((ink) => grounds.map((ground) => [ink, ground, 7]));
  const states = ["good", "worn", "weak", "none"].flatMap((state) => [
    [state, `${state}-soft`, 7],
    [state, "page", 7],
  ]);
  everyPair({ ...tokens, ...coloursIn(onThePhone) }, [...inks, ...states, ["on-field-2", "field", 7]]);
});

// The rules for new pages
const files = (folder) =>
  fs
    .readdirSync(path.join(frontend, "src", folder), { recursive: true })
    .filter((f) => /\.(tsx?|css)$/.test(f))
    .map((f) => path.join(folder, f).replaceAll("\\", "/"));
const drawings = ["screens/PackDrawing.tsx", "screens/LabelSticker.tsx"]; // a picture, and a sticker that is always black on white
test("new pages use the colours of tokens.css and nothing else", () => {
  for (const file of [...files("app/(aeris)"), ...files("screens"), ...files("ui")]) {
    if (file === "ui/tokens.css" || drawings.includes(file)) continue;
    const source = read(file).replace(/url\(#[\w-]+\)/g, "");
    assert.doesNotMatch(source, /!important/, `${file} uses !important`);
    if (file.endsWith(".tsx"))
      assert.doesNotMatch(source, /#[0-9a-f]{6}\b|\brgba?\(|\bhsla?\(/i, `${file} has a colour of its own`);
  }
});
test("no drawing is stretched, because a browser smears its thin lines", () => {
  for (const file of ["app", "screens", "ui", "twin"].flatMap(files))
    assert.doesNotMatch(read(file), /preserveAspectRatio|non-scaling-stroke/, file);
});
test("a page on the server never calls a helper from a file for the browser", () => {
  const all = ["app", "screens", "ui", "server"].flatMap(files).map((file) => {
    const code = read(file);
    return { file, code, browser: /^"use client"/.test(code) };
  });
  // Next.js turns everything in such a file into a reference. Components and hooks may be that, a helper breaks the page.
  const helpers = new Set(
    all
      .filter((x) => x.browser)
      .flatMap((x) => [...x.code.matchAll(/^export (?:async )?(?:function|const|let) ([a-z]\w*)/gm)])
      .map(([, name]) => name)
      .filter((name) => !/^use[A-Z]/.test(name)),
  );
  assert.ok(helpers.size > 0);
  for (const { file, code, browser } of all) {
    if (browser) continue;
    for (const [, names, from] of code.matchAll(/^import \{([^}]+)\} from "([^"]+)"/gm))
      if (/^(?:@\/(?:ui|screens)|\.)/.test(from))
        for (const name of names.split(",").map((n) => n.trim()))
          assert.ok(!helpers.has(name), `${file} calls ${name}, which only works in the browser`);
  }
});
test("what follows from the data is worked out each time, not once", () => {
  // A state keeps its first value. A page that learns more later (more batteries chosen, a photo checked) stays wrong.
  const theySetItThemselves = ["screens/RoleForm.tsx", "screens/ShareForm.tsx"];
  const once = /useState(?:<[^>]*>)?\((?:\(\) => )?[^)\n]*\.(?:length|size|state)\b/;
  assert.match("useState<Paper>(labels.length > 1 ? 1 : 2)", once);
  for (const file of ["app", "screens", "ui"].flatMap(files))
    if (!theySetItThemselves.includes(file)) assert.doesNotMatch(read(file), once, file);
  for (const file of theySetItThemselves) assert.match(read(file), once, `${file} is no exception any more`);
});

test("words are plain: no please, no shouting", () => {
  const { en } = load("text/en.ts");
  const walk = (value, at) => {
    if (typeof value === "string")
      assert.doesNotMatch(value, /\bplease\b|!|successfully|invalid/i, `${at}: ${value}`);
    else if (value && typeof value === "object")
      for (const [k, v] of Object.entries(value)) walk(v, `${at}.${k}`);
  };
  walk(en, "text");
});

test("pressing again after a lost connection sends the same key, other content a new one", () => {
  const { keyFor, saved } = load("ui/use-save.ts").attempts();
  const photo = (name) => new File(["x"], name, { lastModified: 1 });
  const first = keyFor([{ capacity: 34 }, [photo("a.jpg")]]);
  assert.equal(keyFor([{ capacity: 34 }, [photo("a.jpg")]]), first);
  const second = keyFor([{ capacity: 34 }, [photo("b.jpg")]]);
  assert.notEqual(second, first);
  saved();
  assert.notEqual(keyFor([{ capacity: 34 }, [photo("b.jpg")]]), second); // the same test again is a second test
});
test("two minutes before the end the page asks, and it never says a wrong thing", () => {
  const { whatToAsk, StillThereDialog } = load("ui/still-there.tsx");
  assert.deepEqual(
    [
      [3_600_000, false],
      [120_001, true],
      [119_000, false],
      [119_000, true],
      [0, false],
      [-5000, true],
    ].map(([left, final]) => whatToAsk(left, final)),
    [null, null, "ask", "final", "over", "over"],
  );
  const words = (asking) => show(StillThereDialog, { asking, until: "14:32" }).text;
  assert.match(words("ask"), /Still there\?.*At 14:32.*Stay signed in Sign out/);
  assert.match(words("final"), /twelve hours.*At 14:32.*What you typed stays.*Sign in again Later/);
  assert.match(words("over"), /You are signed out.*still on this page.*Sign in again$/);
});
