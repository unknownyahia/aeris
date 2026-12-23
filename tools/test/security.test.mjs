// The pages under docs/security say where to see each thing. This keeps them honest.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../docs/security");
const read = (file) => fs.readFileSync(path.join(folder, file), "utf8");

// The numbers of all questions of level 1 and 2 in OWASP ASVS 5.0.0.
const numbers = `
1.1:1-2 1.2:1-9 1.3:1-11 1.4:1-3 1.5:1-2 2.1:1-3 2.2:1-3 2.3:1-4 2.4:1 3.2:1-2 3.3:1-4 3.4:1-6 3.5:1-5
3.7:1-2 4.1:1-3 4.2:1 4.3:1-2 4.4:1-4 5.1:1 5.2:1-3 5.3:1-2 5.4:1-3 6.1:1-3 6.2:1-12 6.3:1-4 6.4:1-4
6.5:1-5 6.6:1-3 6.8:1-4 7.1:1-3 7.2:1-4 7.3:1-2 7.4:1-5 7.5:1-2 7.6:1-2 8.1:1-2 8.2:1-3 8.3:1 8.4:1
9.1:1-3 9.2:1-4 10.1:1-2 10.2:1-2 10.3:1-4 10.4:1-11 10.5:1-5 10.6:1-2 10.7:1-3 11.1:1-2 11.2:1-3
11.3:1-3 11.4:1-4 11.5:1 11.6:1 12.1:1-3 12.2:1-2 12.3:1-4 13.1:1 13.2:1-5 13.3:1-2 13.4:1-5 14.1:1-2
14.2:1-4 14.3:1-3 15.1:1-3 15.2:1-3 15.3:1-7 16.1:1 16.2:1-5 16.3:1-4 16.4:1-3 16.5:1-3 17.1:1 17.2:1-4
17.3:1-2
`
  .trim()
  .split(/\s+/)
  .flatMap((section) => {
    const [name, parts] = section.split(":");
    return parts.split(",").flatMap((part) => {
      const [from, to = from] = part.split("-").map(Number);
      return Array.from({ length: to - from + 1 }, (_, i) => `${name}.${from + i}`);
    });
  });
const lines = [...read("asvs-level-2.md").matchAll(/^\| (\d+\.\d+\.\d+) \| [12] \| (.+?) \| (?:\*\*)?(yes|no|not applicable)(?:\*\*)? \| (.+) \|$/gm)].map(
  ([, number, question, answer, where]) => ({ number, question, answer, where }),
);

test("Every question of the OWASP list has one answer", () => {
  assert.equal(numbers.length, 253);
  assert.deepEqual(lines.map((l) => l.number), numbers);
  for (const { number, answer, where } of lines) {
    if (answer === "yes") assert.match(where, /\]\(/, `${number} says yes and names no file`);
    else assert.ok(where.length > 5, `${number} gives no reason`);
  }
});

test("The page counts right, and its list of open things is complete", () => {
  const page = read("asvs-level-2.md");
  const count = (answer) => lines.filter((l) => l.answer === answer).length;
  assert.ok(page.includes(`**${count("yes")} yes, ${count("no")} no, ${count("not applicable")} not applicable.**`), "the numbers at the top are old");
  const open = page.slice(page.indexOf("## What is open"), page.indexOf("## V1"));
  assert.deepEqual([...open.matchAll(/\d+\.\d+\.\d+/g)].map((m) => m[0]).sort(), lines.filter((l) => l.answer === "no").map((l) => l.number).sort());
});

test("Every file that the security pages name is there", () => {
  for (const file of fs.readdirSync(folder)) {
    const text = read(file);
    for (const [, link] of text.matchAll(/\]\((?!https?:)([^)#]+)\)/g))
      assert.ok(fs.existsSync(path.join(folder, decodeURIComponent(link))), `${file}: ${link}`);
    for (const [, name] of text.matchAll(/`((?:backend|website|tools|deploy|docs)\/[^`\s]+\.\w+)`/g))
      assert.ok(fs.existsSync(path.join(folder, "../..", name)), `${file}: ${name}`);
  }
});
