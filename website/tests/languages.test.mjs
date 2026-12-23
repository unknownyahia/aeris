// AERIS speaks English and Arabic: every word is there in both, every page says which one it speaks, and Arabic reads from
// right to left.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { frontend, load, speak } from "./load.mjs";
import next from "./stand-ins/next.cjs";

process.env.AERIS_SHOW_UI = "yes";
process.env.APP_ORIGIN = "https://aeris.example";
after(() => speak("en"));
const [{ en }, { ar }] = [load("text/en.ts"), load("text/ar.ts")];
const { text, textIn } = load("text/index.ts");
const files = (folder, end) =>
  fs
    .readdirSync(path.join(frontend, "src", folder), { recursive: true })
    .filter((file) => file.endsWith(end))
    .map((file) => ({ file, code: fs.readFileSync(path.join(frontend, "src", folder, file), "utf8") }));
const isGroup = (value) => typeof value === "object" && value !== null;
/** Every word of a language with its path, such as "battery.plate.serial". Functions need something to say, so they wait. */
const leaves = (group, at = "") =>
  Object.entries(group).flatMap(([name, value]) =>
    isGroup(value) ? leaves(value, `${at}${name}.`) : [[at + name, value]],
  );
const arabic = /[\u0600-\u06ff]/;
/** The marks that keep a name or a value in its own direction. Nobody sees them. */
const plain = (words) => words.replace(/[\u2066-\u2069]/g, "");

test("every word of AERIS is there in Arabic", () => {
  const [english, mine] = [new Map(leaves(en)), new Map(leaves(ar))];
  assert.deepEqual([...mine.keys()].sort(), [...english.keys()].sort());
  // What stays as it is: our name, codes, units, and the names of the columns in a file.
  const same =
    /^(product|language\..*|load\.sheet\..*|load\.columns\.\d\.0|flight\.\w+\.keys|manyDrones\.example|.*\.1)$/;
  const forgotten = [...mine].filter(
    ([at, words]) => typeof words === "string" && words.trim() && !arabic.test(words) && !same.test(at),
  );
  assert.deepEqual(forgotten, []);
  for (const [at, words] of mine) assert.equal(typeof words, typeof english.get(at), at);
});
test("a value has the same unit in both languages, because the unit is sent along", () => {
  for (const [name, [, unit]] of Object.entries(en.test.values)) assert.equal(ar.test.values[name][1], unit);
});
test("Arabic counts in four ways, and two of something change behind a word", () => {
  const { queue, battery, load: file, reports } = ar;
  assert.deepEqual(
    [1, 2, 5, 11, 100, 102].map((n) => plain(queue.title(n))),
    [
      "أمر واحد ينتظرك",
      "أمران في انتظارك",
      "5 أمور في انتظارك",
      "11 أمرًا في انتظارك",
      "100 أمر في انتظارك",
      "102 أمر في انتظارك",
    ],
  );
  assert.equal(plain(queue.tooOld(2)), "مضى على الاختبار الأخير يومان");
  assert.equal(plain(queue.counts(2)), "تُحتسب النتيجة مدة يومين.");
  assert.equal(plain(battery.lost(2, 11)), "فقدت نقطتين خلال 11 شهرًا");
  assert.match(plain(load("text/ar.ts").ar.loaded.add(1)), /^أضف اختبارًا واحدًا$/);
  assert.match(plain(reports.title(9, 2)), /^نجح 9 من أصل قرارين$/);
  assert.ok(file);
});
test("a word is looked up when somebody reads it, so one page can be English and the next one Arabic", () => {
  const t = text.places;
  assert.equal(t.fleet, "Fleet");
  speak("ar");
  assert.equal(t.fleet, "الأسطول");
  assert.deepEqual(Object.keys(text.routes), Object.keys(en.routes));
  assert.deepEqual({ ...text.places }, ar.places);
  assert.ok("fleet" in t && !("moon" in t));
  speak("en");
  assert.equal(textIn("ar").places.fleet, "الأسطول");
});
test("no file reads a word while it loads: it would keep the language of the first person", () => {
  for (const folder of ["screens", "ui", "twin"])
    for (const { file } of [...files(folder, ".tsx"), ...files(folder, ".ts")])
      if (file !== "fonts.ts") load(`${folder}/${file}`); // stand-ins/speaker.cjs says no
});

test("a browser loads the words of one language, and not of both", () => {
  const { imports } = JSON.parse(fs.readFileSync(path.join(frontend, "package.json"), "utf8"));
  const forBrowsers = fs.readFileSync(path.join(frontend, imports["#words"].browser), "utf8");
  // Only `await import(…)`, which waits until it is needed.
  assert.doesNotMatch(forBrowsers, /^import (?!type )/m);
  for (const { file, code } of [
    ...files("screens", ".tsx"),
    ...files("ui", ".tsx"),
    ...files("twin", ".tsx"),
  ])
    assert.doesNotMatch(code, /from "@\/text\/(?:en|ar)"/, file);
});
test("the language is the chosen one, and before anybody has chosen, the first one of the browser that AERIS speaks", () => {
  const { languageFrom } = load("server/cookies.ts");
  const { wished } = load("text/language.ts");
  for (const [accepted, language] of [
    ["ar-QA,ar;q=0.9,en;q=0.8", "ar"],
    ["fr-FR,fr;q=0.9,ar;q=0.5", "ar"],
    ["en-GB,en;q=0.9,ar;q=0.8", "en"],
    ["en;q=0.3,ar;q=0.8", "ar"],
    ["ar;q=0,en", "en"],
    ["de", "en"],
    ["", "en"],
    [null, "en"],
  ])
    assert.equal(wished(accepted), language, String(accepted));
  const from = (cookie, accepted) =>
    languageFrom(new Headers({ ...(cookie && { cookie }), "accept-language": accepted }));
  assert.equal(from("__Host-aeris-language=en", "ar"), "en");
  assert.equal(from("a=1; __Host-aeris-language=ar; b=2", "en"), "ar");
  assert.equal(from("__Host-aeris-language=klingon", "ar"), "ar");
  assert.equal(from("x__Host-aeris-language=ar", "en"), "en");
});
test("whoever chooses a language comes back to the same page, and never to another website", async () => {
  const { POST } = load("app/language/route.ts");
  const choose = async (to, referer) => {
    next.request();
    const body = new URLSearchParams({ to });
    const answer = await POST(
      new Request("https://aeris.example/language", {
        method: "POST",
        body,
        headers: referer ? { referer } : {},
      }),
    );
    return { status: answer.status, to: answer.headers.get("location"), kept: next.written() };
  };
  const page = "https://aeris.example/parts/all?where=IN_STOCK";
  const { status, to, kept } = await choose("ar", page);
  assert.deepEqual([status, to], [303, page]);
  assert.equal(kept.length, 1);
  const { name, value, httpOnly, secure, sameSite, maxAge } = kept[0];
  assert.deepEqual([name, value], ["__Host-aeris-language", "ar"]);
  assert.ok(httpOnly && secure && sameSite === "lax" && maxAge > 300 * 24 * 3600);
  assert.equal((await choose("en", "https://evil.example/parts")).to, "https://aeris.example/");
  assert.equal((await choose("en")).to, "https://aeris.example/");
  assert.deepEqual((await choose("klingon", page)).kept, []);
});
test("every page and every frame finds out its language before it says anything", () => {
  const finds = /await (?:Promise\.all\(\[\s*)?(?:here|person|tongue|forNewDrones)\(/;
  for (const { file, code } of files("app", ".tsx")) {
    if (/error\.tsx$/.test(file) || !/export default/.test(code)) continue;
    const body = code.slice(code.indexOf(") {", code.indexOf("export default")));
    const found = body.search(finds);
    const words = body.search(/\btext\.|return\s*\(?\s*<|<[A-Z]\w+[\s/>]/);
    if (words >= 0) assert.ok(found >= 0 && found < words, file);
    assert.doesNotMatch(code, /export const metadata[^;]*\btext\./, `${file}: titled(() => …)`);
  }
});

test("numbers stay in one piece in an Arabic line, and days have Arabic months", () => {
  const { amount, measured, percent, withUnit, tolerance, shortDay, longMonth, duration, fileSize, clock } =
    load("ui/format.ts");
  const { countryName } = load("ui/countries.ts");
  const at = "2026-12-12T09:05:00Z";
  const all = () => [
    measured(34, 0.4).both,
    withUnit(amount(2124), "Wh"),
    tolerance("0.4", "Ah"),
    percent(83.4),
    `${shortDay(at, at)}, ${clock(at)}`,
    longMonth("2024-08"),
    duration(125),
    fileSize(3_200_000),
    countryName("QA"),
  ];
  assert.deepEqual(all(), [
    "34.0 ± 0.4",
    "2,124 Wh",
    "± 0.4 Ah",
    "83%",
    "12 Dec, 12:05",
    "August 2024",
    "2 h 5 min",
    "3.2 MB",
    "Qatar",
  ]);
  speak("ar");
  const [value, unit, exact, share, ...others] = all();
  // Unicode, annex 9: "this piece reads from left to right" and its end.
  for (const [one, words] of [
    [value, "34.0 ± 0.4"],
    [unit, "2,124 Wh"],
    [exact, "± 0.4 Ah"],
    [share, "83%"],
  ])
    assert.equal(one, `\u2066${words}\u2069`);
  assert.deepEqual(others, ["12 ديسمبر, 12:05", "أغسطس 2024", "2 س 5 د", "3.2 ميغابايت", "قطر"]);
  assert.equal(withUnit("187", text.cycles), "187 دورة", "an Arabic word reads the other way by itself");
  speak("en");
});
test("whoever types with an Arabic keyboard is understood", () => {
  const { latinDigits } = load("ui/format.ts");
  assert.equal(latinDigits("٣٤٫٥ ۳۴٫۵ ١٬٢٠٠"), "34.5 34.5 1,200");
  assert.equal(load("screens/test-check.ts").number("٣٤٫٥"), 34.5);
  assert.equal(load("screens/model-facts.ts").numberTyped("٢٬١٣٢"), 2132);
  assert.equal(load("screens/decision-facts.ts").moneyOf("-١٬١٥٠"), -1150);
  assert.equal(load("screens/drone-facts.ts").tidyCode("ax ١٣"), "AX-13");
});
test("the styles say start and end, and never left and right, unless a piece always reads from left to right", () => {
  // A caliper, a camera and a flying drone look the same in every language.
  const same = /caliper|health-bar|camera|s-aim|rivet|\.t-|chart|summary::before/;
  const wrong = [];
  for (const { file, code } of [
    ...files("ui", ".css"),
    ...files("screens", ".css"),
    ...files("twin", ".css"),
  ])
    for (const [, selector, rules] of code
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (same.test(selector) || /\[dir="rtl"\]/.test(selector)) continue;
      const sides = rules.match(
        /(?:^|[;\s])(?:margin|padding|border)-(?:left|right)\b[^;]*|(?:^|[;\s])(?:left|right):[^;]*|text-align: (?:left|right)/g,
      );
      const four = [
        ...rules.matchAll(/(?:margin|padding|inset|border-width): (\S+) (\S+) (\S+) (\S+);/g),
      ].filter(([, , right, , left]) => !/[()]/.test(right + left) && right !== left);
      if (sides || four.length) wrong.push(`${file}: ${selector.trim()} ${sides ?? four[0][0]}`);
    }
  assert.deepEqual(wrong, []);
});

// Every page, drawn from the same samples as the previews

const { default: Preview } = load("app/(aeris)/ui/[screen]/page.tsx");
const names = [
  ...(load("app/(aeris)/ui/[screen]/page.tsx") &&
    files("app/(aeris)/ui", "page.tsx")
      .find(({ file }) => file === "page.tsx")
      .code.matchAll(/^ {4}"([a-z-]+)",$/gm)),
].map(([, name]) => name);
const drawn = async (name, language) => {
  next.request({ headers: { "accept-language": language } });
  return renderToString(
    React.createElement(React.Fragment, null, await Preview({ params: Promise.resolve({ screen: name }) })),
  );
};
const said = (html) =>
  [...html.replace(/<(script|style|\w+(?= [^>]*lang="en"))[\s\S]*?<\/\1>/g, "").matchAll(/>([^<]+)</g)]
    .map(([, words]) =>
      plain(words)
        .replace(/&#x27;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, "&")
        .trim(),
    )
    .filter(Boolean);
test("no sentence of the English file stands on any Arabic page", async () => {
  assert.ok(names.length > 90, `${names.length} previews`);
  // Words that are also data in the samples: a role, a reason that somebody typed, a name.
  const sentences = new Set(
    leaves(en)
      .filter(([, words]) => typeof words === "string" && /[a-z]{2}.*[a-z]/i.test(words))
      .filter(([at, words]) => words !== leaves(ar).find(([same]) => same === at)[1])
      .map(([, words]) => words),
  );
  for (const words of ["It is lost", "It was another battery"]) sentences.delete(words);
  const wrong = [];
  for (const name of names) {
    const html = await drawn(name, "ar");
    for (const words of said(html)) if (sentences.has(words)) wrong.push(`${name}: ${words}`);
    // A piece with its own direction that begins with a comma would show it at the wrong end.
    assert.doesNotMatch(html, /\u2068[،؛]/, name);
  }
  assert.deepEqual(wrong, []);
});
