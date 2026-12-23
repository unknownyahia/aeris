// Every page of AERIS in the four looks of playwright.config.ts: two languages, day and night, a computer and a phone.
import { readdirSync } from "node:fs";
import path from "node:path";
import { expect, expectGood, test } from "./aeris";

const folder = path.resolve(__dirname, "../src/app/(aeris)");
/** The pages stand in the folders of the website, so a new one is tried out without telling anybody. */
const pages = readdirSync(folder, { recursive: true, encoding: "utf8" })
  .filter((file) => path.basename(file) === "page.tsx")
  .map((file) => `/${path.dirname(file).split(path.sep).join("/")}`.replace(/^\/\.$/, "/"))
  // Tested below, in organisations.spec.ts and in file-with-tests.spec.ts. And /ui is only for building AERIS.
  .filter(
    (page) =>
      !["/[...nothing]", "/join/[secret]", "/parts/import/[id]", "/ui", "/ui/[screen]"].includes(page),
  )
  .sort();

test.describe.configure({ mode: "parallel" });
for (const page of pages)
  test(`${page} is good for everybody`, async ({ as, addresses, locale }) => {
    const khalid = await as("khalid");
    const answer = await khalid.goto(await addresses(page));
    expect(answer?.status()).toBe(200);
    const arabic = locale === "ar-QA";
    await expect(khalid.locator("html")).toHaveAttribute("lang", arabic ? "ar" : "en");
    await expect(khalid.locator("html")).toHaveAttribute("dir", arabic ? "rtl" : "ltr");
    await expectGood(khalid);
  });

test("an address that leads nowhere says so, in the look of AERIS", async ({ as, complaints }) => {
  const noor = await as("noor");
  for (const address of ["/nothing/here", "/parts/00000000-0000-7000-8000-000000000000"]) {
    const answer = await noor.goto(address);
    expect(answer?.status()).toBe(404);
    await expect(noor.getByRole("heading", { level: 1 })).toBeVisible();
    await expectGood(noor);
  }
  complaints.length = 0; // The browser itself reports each 404.
});
