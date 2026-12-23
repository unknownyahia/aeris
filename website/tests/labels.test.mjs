// The sticker on a battery: that a phone can read it, what it opens, and what a stranger sees.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import decodeQR from "qr/decode.js";
import { frontend, load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const { who, now, may, part, label } = sample;
const screen = (name) => load(`screens/${name}.tsx`)[name];
const nothing = async () => ({ ok: true, value: undefined });
const files = (folder) =>
  fs
    .readdirSync(path.join(frontend, "src", folder), { recursive: true })
    .filter((file) => file.endsWith(".css"))
    .map((file) => path.join(frontend, "src", folder, file));

// The code

/** Paints the code of a label as a printer would, eight dots for each square, and spoils a part of it. */
function printed(url, damage = () => undefined) {
  const { QrCode } = load("ui/show.tsx");
  const { html } = show(QrCode, { value: url, size: "25mm", label: "" });
  const squares = Number(html.match(/viewBox="-1 -1 (\d+)/)[1]) - 2;
  const dark = Array.from({ length: squares }, () => Array(squares).fill(false));
  for (const [, x, y, run] of html.match(/<path d="([^"]+)"/)[1].matchAll(/M(\d+) (\d+)h(\d+)/g))
    dark[y].fill(true, Number(x), Number(x) + Number(run));
  const [dots, frame] = [8, 4];
  const width = (squares + 2 * frame) * dots;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let i = 0; i < width * width; i++) {
    const [x, y] = [(i % width) / dots - frame, Math.floor(i / width) / dots - frame];
    const spoiled = damage(x, y, squares);
    const black = spoiled ?? dark[Math.floor(y)]?.[Math.floor(x)] ?? false;
    data.fill(black ? 0 : 255, i * 4, i * 4 + 3);
  }
  return { data, width, height: width, squares };
}
const read = (picture) => {
  try {
    return decodeQR(picture);
  } catch {
    return null;
  }
};

test("a phone reads the address of the label, in capitals", () => {
  assert.equal(read(printed(label.url)), label.url.toUpperCase());
  assert.equal(
    new URL(label.url.toUpperCase()).host,
    new URL(label.url).host,
    "a host is the same in capitals",
  );
});
test("capitals make larger squares, so the phone can be further away", () => {
  const { default: encodeQR } = createRequire(import.meta.url)("qr");
  const small = encodeQR(label.url, "raw", { ecc: "quartile", border: 1 }).length - 2;
  assert.deepEqual([printed(label.url).squares, small], [33, 37]);
});
test("a scratch and a dirty corner do no harm", () => {
  const scratch = (x, y) => (Math.abs(x - y * 0.8 - 6) < 1.5 ? false : undefined);
  assert.equal(read(printed(label.url, scratch)), label.url.toUpperCase());
  // The corner without a large square, and a fifth of the whole code.
  const corner = (x, y, n) => (Math.min(x, y) > n * (1 - Math.sqrt(0.2)) ? true : undefined);
  assert.equal(read(printed(label.url, corner)), label.url.toUpperCase());
  // This is why 16 letters stand next to the code.
  const square = (x, y) => (x < 8 && y < 8 ? false : undefined);
  assert.equal(
    read(printed(label.url, square)),
    null,
    "without one of the large squares, no reader finds it",
  );
});

// The pages

test("the label says which battery it belongs on, and what to type when the code is gone", () => {
  const props = { who, now, may, part, onThisComputer: false, replace: nothing };
  const { text } = show(screen("LabelScreen"), props);
  assert.ok(text.includes("Halden HX-41") && text.includes("No. HT-88213") && text.includes("BAT-0142"));
  assert.ok(text.includes("7Q2M9XKD 4RTV8NBH") && !text.includes("3WCE6YJF5A"));
  assert.ok(text.includes("Make a new label") && !text.includes("runs only on this computer"));
  assert.ok(
    show(screen("LabelScreen"), { ...props, onThisComputer: true }).text.includes("a phone cannot open"),
  );
});
test("only whoever has the battery in hand makes a new label", () => {
  const offered = (more) =>
    show(screen("LabelScreen"), {
      who,
      now,
      may,
      part,
      onThisComputer: false,
      replace: nothing,
      ...more,
    }).text.includes("Make a new label");
  assert.ok(offered({}));
  assert.ok(!offered({ may: ["READ", "EVIDENCE_ADD"] }));
  const elsewhere = { id: "x", name: "Somebody else" };
  assert.ok(!offered({ part: { ...part, owner: elsewhere, holder: elsewhere } }), "a guest does not");
});
test("a label that was replaced stays in the list, with the reason and the person", () => {
  const { text } = show(screen("LabelScreen"), {
    ...{ who, now, may, onThisComputer: false, replace: nothing },
    part: { ...part, labels: [label, sample.lostLabel] },
  });
  assert.ok(text.includes("Labels of before") && text.includes("0H4K8W2Q Z7YV3N6T It is lost Sami Haddad"));
});
test("whoever registered thirty batteries this morning finds exactly those chosen", () => {
  const props = { who, now, labels: { items: sample.partLabels, next: "a+b" }, onThisComputer: false };
  const { text, html } = show(screen("LabelsScreen"), props);
  assert.equal((html.match(/type="checkbox" aria-label="Choose BAT-\d+" checked=""/g) ?? []).length, 30);
  assert.ok(text.includes("Print 30 labels") && text.includes("2 sheets"));
  assert.ok(html.includes('href="/parts/labels?after=a%2Bb"'));
  const old = sample.partLabels.slice(30);
  const later = show(screen("LabelsScreen"), { ...props, labels: { items: old, next: null }, search: "HT" });
  assert.ok(later.text.includes("Choose batteries first") && !later.text.includes("Only the new ones"));
});

test("only labels come out of the printer as small as a label", () => {
  // A page size without a name holds for every page of AERIS, also for a history that somebody wants on A4.
  const sizes = files("ui")
    .concat(files("screens"))
    .flatMap((file) =>
      [...fs.readFileSync(file, "utf8").matchAll(/@page([^{]*)\{/g)].map(([, name]) => name.trim()),
    );
  assert.deepEqual(sizes.sort(), ["label", "sheet"]);
});

// What a stranger sees

test("the letters are light: this page has to open in a field, with one bar of signal", () => {
  const size = (font) => fs.statSync(path.join(frontend, "src/ui/fonts", font)).size / 1024;
  const needed = ["archivo.woff2", "plex-arabic-400.woff2", "plex-arabic-700.woff2"];
  const sum = needed.reduce((all, font) => all + size(font), 0);
  assert.ok(sum < 80, `${Math.round(sum)} KB. fonts/LICENCES.md says how to cut them`);
  const css = fs.readFileSync(path.join(frontend, "src/screens/screens.css"), "utf8");
  const word = css.match(/\.s-public\[lang="en"\] \.s-public-top a \{([^}]*)\}/)[1];
  assert.ok(/font-family/.test(word) && !/var\(--font/.test(word), "the word for Arabic fetches no font");
});
const passport = (more = {}) =>
  show(screen("PublicPassportScreen"), {
    ...{ passport: sample.passport, language: "en", otherHref: "?in=ar", here: `/p/${label.token}` },
    ...more,
  });
test("the public page never shows anything about this one battery", () => {
  for (const language of ["en", "ar"]) {
    const { text, html } = passport({ language });
    assert.ok(text.includes("HX-41") && text.includes("41 Ah"));
    assert.doesNotMatch(text, /83|HT-88213|BAT-0142|Doha/);
    assert.match(html, language === "ar" ? /lang="ar" dir="rtl"/ : /lang="en" dir="ltr"/);
  }
});
test("it needs no program: every way on is a link or a form", () => {
  const { html } = passport();
  const [declaration, waste] = sample.passport.documents;
  assert.ok(html.includes(`href="/p/${label.token}/${declaration.fileId}"`));
  assert.ok(html.includes(`href="/p/${label.token}/${waste.fileId}"`));
  assert.ok(html.includes(`href="/sign-in?return=%2Fp%2F${label.token}"`) && html.includes('href="?in=ar"'));
  const there = { id: who.organisationId, name: who.organisation };
  const other = passport({ you: { organisation: "Al Wakra Drone Repair", elsewhere: there } });
  assert.match(other.html, new RegExp(`<form[^>]* action="/p/${label.token}/open"[^>]*>`));
  assert.ok(other.text.includes("Open it for Doha Agri Drones") && !other.text.includes("Sign in"));
});
test("whoever is signed in and may not see it learns how to get there", () => {
  const { text } = passport({ you: { organisation: "Al Wakra Drone Repair", partnerCode: "7K3M9-QX2TB" } });
  assert.ok(text.includes("Al Wakra Drone Repair has no permission for this one."));
  assert.ok(text.includes("Your partner code 7K3M9-QX2TB") && !text.includes("Sign in"));
});
test("an unknown label and a cancelled one look exactly the same, and trouble of ours looks different", () => {
  const { text } = passport({ passport: null });
  assert.ok(text.includes("This label is not in use") && !text.includes("Sign in"));
  assert.ok(passport({ passport: null, trouble: true }).text.includes("AERIS does not answer right now"));
});
test("a motor is no battery", () => {
  const motor = { partCode: "MOT-0287", type: "HM-9", category: "MOTOR", retired: true };
  const { text } = passport({ passport: motor });
  assert.ok(text.includes("Motor") && text.includes("Do not put it into a drone."));
  assert.doesNotMatch(text, /[Bb]attery|charge/);
});
test("the page speaks the first language of the phone that we know", () => {
  const { languageOf } = load("text/public.ts");
  for (const [accepted, language] of [
    ["ar-QA,ar;q=0.9,en;q=0.8", "ar"],
    ["fr-FR,fr;q=0.9,ar;q=0.5", "ar"],
    ["en-GB,en;q=0.9,ar;q=0.8", "en"],
    ["de", "en"],
    [null, "en"],
  ])
    assert.equal(languageOf(accepted), language, String(accepted));
});

// The addresses

test("a label is 26 signs without I, L, O and U, large or small", () => {
  const { isLabel } = load("server/labels.ts");
  assert.ok(isLabel(label.token) && isLabel(label.token.toLowerCase()));
  for (const text of [
    "",
    "x",
    label.token.slice(1),
    `${label.token}A`,
    label.token.replace("7", "U"),
    "../../parts",
  ])
    assert.ok(!isLabel(text), text);
});
test("a label opens the page for the hand on a phone, and the large one at a desk", () => {
  const { isPhone } = load("server/labels.ts");
  const says = (headers) => isPhone(new Headers(headers));
  const [android, iphone, ipad, desk] = [
    "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  ];
  assert.deepEqual(
    [android, iphone, ipad, desk].map((agent) => says({ "user-agent": agent })),
    [true, true, false, false],
  );
  assert.equal(says({ "sec-ch-ua-mobile": "?1" }), true);
  assert.equal(says({}), false, "whoever hides it gets the large page");
});
test("AERIS knows whether a phone can open its address", () => {
  const { isOnThisComputer } = load("server/addresses.ts");
  const before = process.env.APP_ORIGIN;
  for (const [origin, alone] of [
    ["http://localhost:3206", true],
    ["http://127.0.0.1:3206", true],
    ["http://[::1]:3206", true],
    ["http://192.168.1.20:3206", false],
    ["https://aeris.example", false],
    ["https://localhost.example", false],
  ]) {
    process.env.APP_ORIGIN = origin;
    assert.equal(isOnThisComputer(), alone, origin);
  }
  if (before === undefined) delete process.env.APP_ORIGIN;
  else process.env.APP_ORIGIN = before;
});
