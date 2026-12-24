// People who ask more than AERIS answers one person in a minute (300 questions, and a page has about three).
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, expectGood, folder, pages, test } from "./aeris";

const words = [
  "",
  "x",
  "-1",
  "99999999999999999999",
  "%00",
  "%FF",
  "%F0%9F%98%80%27%22%3Cb%3E",
  "x".repeat(2_000),
];
/** Every word that a page of AERIS reads behind the question mark. A page takes no notice of one that it does not know. */
const names =
  "about after category code drone fleet from health in model news row search show slot then todo where year".split(
    " ",
  );
const ids = ["x", "%27", "%0A", "00000000-0000-0000-0000-000000000000"];

test("no address makes a page stumble, whatever somebody types into it", async ({
  as,
  addresses,
  complaints,
}) => {
  test.setTimeout(300_000);
  // Two people take turns, and they take their time.
  const people = [await as("khalid"), await as("noor")].map((page) => page.context().request);
  const stumbled: string[] = [];
  let asked = 0;
  const ask = async (address: string) => {
    await new Promise((next) => setTimeout(next, 400));
    const answer = await people[asked++ % people.length].get(address, { maxRedirects: 0 });
    if (answer.status() >= 500) stumbled.push(`${answer.status()} ${address.slice(0, 120)}`);
  };
  for (const page of pages) {
    const address = await addresses(page);
    if (readFileSync(path.join(folder, page, "page.tsx"), "utf8").includes("searchParams"))
      for (const word of words) await ask(`${address}?${names.map((name) => `${name}=${word}`).join("&")}`);
    for (const [id] of address.matchAll(/[0-9a-f-]{36}/g))
      for (const word of ids) await ask(address.replace(id, word));
  }
  expect(stumbled).toEqual([]);
  expect(asked).toBeGreaterThan(200);
  complaints.length = 0;
});

test("whoever asks too much reads that it was a lot, and not that something is broken", async ({
  as,
  complaints,
}) => {
  const omar = await as("omar");
  const eight = () => Promise.all(Array.from({ length: 8 }, () => omar.request.get("/reports")));
  while ((await eight()).every((answer) => answer.ok()));
  await omar.goto("/reports");
  await expect(omar.getByRole("heading", { level: 1 })).toHaveText("Too much at once");
  await expect(omar.locator("main")).toContainText("Wait a minute");
  await expectGood(omar);
  complaints.length = 0; // The browser itself reports an answer without a page.
});
