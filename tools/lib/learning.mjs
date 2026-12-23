// How AERIS learns: every mistake with its cause and with the test that stops it from coming back, and every decision with
// its reason, with what else was possible, and with what would change our mind. docs/learning/README.md explains it.
import fs from "node:fs";
import path from "node:path";

export const mistakesFile = "docs/learning/mistakes.md";
export const decisionsFolder = "docs/decisions";
const areas = ["backend", "website", "database", "tools", "deploy", "plan"];

/** When a mistake was found, from cheap to expensive. */
export const found = ["while building", "in a review", "by a check", "by the self-test", "by the drill", "by measuring", "by using it", "after the release", "by a customer"];
/** What was behind it. Few kinds, so the ones that come again and again stand out. */
export const kinds = {
  "only the good case": "We tried what should work, and not the worst that can happen",
  "the test took another way": "A test passed, but it did not go the way that a person goes",
  "the wrong thing was measured": "We measured what is easy, and not what counts",
  "one thing in two places": "Two places said something about the same thing, and only one was changed",
  "believed and not looked": "We were sure, and did not check",
  "a change with a long shadow": "A change here broke something far away",
  "unclear words": "It worked, and a person could not know that or was told something wrong",
  "more was open than needed": "Somebody could see or do more than the job needs",
};

const parts = (text, names) =>
  Object.fromEntries(
    names.map((name) => {
      const at = text.indexOf(`**${name}**`);
      if (at < 0) return [name, ""];
      const rest = text.slice(at + name.length + 4);
      const end = rest.search(/\n\*\*[^*\n]+[.?:]\*\*|\n\*\*What else was possible\*\*/);
      return [name, (end < 0 ? rest : rest.slice(0, end)).trim()];
    }),
  );

const mistakeParts = ["What happened.", "Why.", "What we changed.", "What stops it.", "What we learned."];
/** The mistakes, the newest first. A folder that learned nothing yet has none. */
export function readMistakes(root) {
  if (!fs.existsSync(path.join(root, mistakesFile))) return [];
  const text = fs.readFileSync(path.join(root, mistakesFile), "utf8").replaceAll("\r\n", "\n");
  return text
    .split(/^## (?=\d+\. )/m)
    .slice(1)
    .map((piece) => {
      const [, number, title] = piece.match(/^(\d+)\. (.*)$/m);
      const facts = piece.match(/^(\d{4}-\d\d-\d\d)\. Found ([^.]+)\. Behind it: ([^.]+)\. Areas: ([^.]+)\.(?: The same as (\d+)\.)?$/m);
      const [, day, when, kind, where, again] = facts ?? [];
      return { number: Number(number), title, day, found: when, kind, areas: where?.split(", ") ?? [], again: again && Number(again), ...parts(piece, mistakeParts) };
    });
}

const decisionParts = ["The question.", "We chose:", "What else was possible", "What would change our mind.", "How we see whether it was right."];
/** The decisions, the oldest first. The form is that of MADR (https://adr.github.io/madr/), in plain words. */
export function readDecisions(root) {
  const folder = path.join(root, decisionsFolder);
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder)
    .filter((name) => /^\d{4}-.*\.md$/.test(name))
    .sort()
    .map((name) => {
      const text = fs.readFileSync(path.join(folder, name), "utf8").replaceAll("\r\n", "\n");
      const head = text.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";
      const say = Object.fromEntries(head.split("\n").map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1).trim()]));
      const [, number, title] = text.match(/^# (\d+)\. (.*)$/m) ?? [];
      const all = parts(text, decisionParts);
      const options = [...all["What else was possible"].matchAll(/^\| (?!-|Option)(.+?) \| (.+?) \| (.+?) \|$/gm)].map(([, option, forIt, whyNot]) => ({ option, forIt, whyNot }));
      return { file: `${decisionsFolder}/${name}`, number: Number(number), title, status: say.status, day: say.date, written: say.written, areas: say.areas?.split(", ") ?? [], again: say["look-again"], options, ...all, text };
    });
}

/**
 * The links and pictures of a text whose target has to exist. Words in `quotes` have to stand in the file, for example the
 * name of a test.
 */
function brokenLinks(root, from, text) {
  const problems = [];
  let links = 0;
  const pictures = [...text.matchAll(/ (?:src|srcset)="([^"\s]+)"/g)].map(([, target]) => [, "", target]);
  for (const [, words, target] of [...text.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g), ...pictures]) {
    if (/^https?:/.test(target)) continue;
    links++;
    const file = path.join(root, path.dirname(from), decodeURI(target.split("#")[0]));
    if (!fs.existsSync(file)) problems.push(`names ${target}, which does not exist`);
    else if (!fs.statSync(file).isDirectory()) for (const [, name] of words.matchAll(/`([^`]+)`/g)) if (!fs.readFileSync(file, "utf8").includes(name)) problems.push(`names "${name}", and ${path.basename(file)} has no such thing any more`);
  }
  return { links, problems };
}
/** Every document of the folder, and the links in it that lead nowhere. */
export function deadLinks(root, files) {
  return files.flatMap((file) => brokenLinks(root, file, fs.readFileSync(path.join(root, file), "utf8").replace(/```[\s\S]*?```/g, "")).problems.map((text) => `${file} ${text}`));
}
const isDay = (text) => /^\d{4}-\d\d-\d\d$/.test(text ?? "") && !Number.isNaN(Date.parse(text));

/** Finds what is missing. A mistake without a guard can come back, and a decision without its alternatives teaches nothing. */
export function learningProblems(root) {
  const problems = [];
  const mistakes = readMistakes(root);
  mistakes.forEach((m, i) => {
    const say = (text) => problems.push(`Mistake ${m.number} ${text}`);
    if (m.number !== mistakes.length - i) say(`should have the number ${mistakes.length - i}. The newest stands first`);
    if (!isDay(m.day)) say("needs its line: day, when it was found, what was behind it, and the areas");
    else {
      if (!found.includes(m.found)) say(`was found "${m.found}". Choose from: ${found.join(", ")}`);
      if (!kinds[m.kind]) say(`has "${m.kind}" behind it. Choose from: ${Object.keys(kinds).join(", ")}`);
      for (const area of m.areas) if (!areas.includes(area)) say(`belongs to "${area}". Choose from: ${areas.join(", ")}`);
      if (m.again && !(m.again < m.number)) say(`is the same as ${m.again}, which does not come before it`);
    }
    for (const part of mistakeParts) if (!m[part]) say(`does not say "${part}"`);
    const { links, problems: broken } = brokenLinks(root, mistakesFile, m["What stops it."]);
    if (!links) say("names nothing that stops it from coming back");
    for (const text of broken) say(text);
  });
  const decisions = readDecisions(root);
  const byNumber = new Map(decisions.map((d) => [d.number, d]));
  decisions.forEach((d, i) => {
    const say = (text) => problems.push(`${d.file} ${text}`);
    if (d.number !== i + 1 || !d.file.includes(`/${String(i + 1).padStart(4, "0")}-`)) say(`should have the number ${i + 1}`);
    if (!isDay(d.day) || !isDay(d.written)) say("needs its date, and the day it was written down");
    if (!d.areas.length || d.areas.some((area) => !areas.includes(area))) say(`needs its areas: ${areas.join(", ")}`);
    if (!/^(?:never|on \d{4}-\d\d-\d\d|when .+)$/.test(d.again ?? "")) say('has to say when to look at it again: "on 2027-06-01", "when ..." or "never"');
    for (const part of decisionParts) if (!d[part]) say(`does not say "${part}"`);
    if (d.options.length < 2) say("needs at least two other ways that were possible, each with the reason against it");
    const next = d.status?.match(/^replaced by (\d+)$/)?.[1];
    if (!next && d.status !== "in force") say('is either "in force" or "replaced by" a number');
    if (next && !byNumber.has(Number(next))) say(`is replaced by ${next}, which does not exist`);
    for (const text of brokenLinks(root, d.file, d.text).problems) say(text);
  });
  return problems;
}

/** Decisions whose day has come. */
export function toLookAtAgain(decisions, today = new Date().toISOString().slice(0, 10)) {
  return decisions.filter((d) => d.status === "in force" && (d.again.match(/^on (.+)$/)?.[1] ?? "9999") <= today);
}

/** Everything that was learned about something. */
export function search(root, words) {
  const all = words.map((word) => word.toLowerCase());
  const fits = (text) => all.every((word) => text.toLowerCase().includes(word));
  return {
    decisions: readDecisions(root).filter((d) => fits(d.text) || words.join() === String(d.number)),
    mistakes: readMistakes(root).filter((m) => fits([m.title, ...mistakeParts.map((part) => m[part])].join("\n"))),
  };
}

/** How the mistakes are spread: the later they are found, the more they cost, and the kind that comes most needs the next guard. */
export function mistakesInNumbers(mistakes) {
  const count = (key, order) => order.map((name) => [name, mistakes.filter((m) => m[key] === name).length]).filter(([, n]) => n);
  return { found: count("found", found), kinds: count("kind", Object.keys(kinds)).sort((a, b) => b[1] - a[1]) };
}
