import type { Page } from "@playwright/test";
import { expect, openPart, test } from "./aeris";

/** The sign next to "Search". Whoever sees it may press it. */
const key = (page: Page) => page.locator(".a-find kbd");

test("the page shows the key for the search only when it listens to it", async ({ as }) => {
  const noor = await as("noor");
  let run = () => {};
  const slow = new Promise<void>((next) => (run = next));
  await noor.route("**/_next/static/**/*.js", async (route) => {
    await slow;
    await route.continue();
  });
  await noor.goto("/reports", { waitUntil: "commit" });
  await expect(noor.getByRole("button", { name: "Search" })).toBeVisible();
  await expect(key(noor)).toBeHidden();
  run();
  await expect(key(noor)).toBeVisible();
  await noor.keyboard.press("/");
  await expect(noor.getByRole("dialog")).toBeVisible();
});

test("a slash finds everything, without the mouse", async ({ as }) => {
  const noor = await as("noor");
  await noor.goto("/reports");
  await expect(key(noor)).toBeVisible();
  await noor.keyboard.press("/");
  const search = noor.getByRole("dialog");
  await expect(search).toBeVisible();
  await noor.keyboard.type("bat-014");
  const found = search.locator(".s-hit");
  await expect(found.first()).toBeVisible();
  const second = await found.nth(1).locator(".a-code").textContent();
  await noor.keyboard.press("ArrowDown");
  await noor.keyboard.press("ArrowDown");
  await expect(noor.locator(":focus .a-code")).toHaveText(second!);
  await noor.keyboard.press("Escape");
  await expect(search).toBeHidden();
});

test("Enter opens the first one, even before the answer is there", async ({ as }) => {
  const noor = await as("noor");
  await noor.goto("/");
  await expect(key(noor)).toBeVisible();
  await noor.getByRole("button", { name: "Search" }).click();
  await noor.keyboard.type("BAT-0142");
  await noor.keyboard.press("Enter");
  await noor.waitForURL(/\/parts\/[0-9a-f-]{36}$/);
  await expect(noor.getByRole("heading", { level: 1 })).toContainText("BAT-0142");
  await expect(noor).toHaveTitle("BAT-0142 | AERIS");
});

test("nothing found is a sentence, and an Arabic keyboard finds the same", async ({ as }) => {
  const noor = await as("noor");
  await noor.goto("/");
  await expect(key(noor)).toBeVisible();
  await noor.keyboard.press("/");
  await noor.keyboard.type("zz-top");
  await expect(noor.getByText("Nothing of yours carries")).toBeVisible();
  await noor.getByRole("searchbox").fill("bat ٠١٤٢");
  await expect(noor.getByRole("dialog").getByText("BAT-0142").first()).toBeVisible();
});

test("the places and the search stay in view while a long page goes by", async ({ as }) => {
  const noor = await as("noor");
  await openPart(noor, "BAT-0142");
  await noor.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect(noor.getByRole("heading", { level: 1 })).not.toBeInViewport();
  await expect(noor.getByRole("link", { name: "Fleet", exact: true })).toBeInViewport();
  await expect(noor.getByRole("button", { name: "Search" })).toBeInViewport();
});
