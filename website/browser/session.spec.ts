import { expect, signIn, test } from "./aeris";

test("signing out ends it everywhere, and the way back shows nothing", async ({ stranger }) => {
  const page = await stranger();
  await page.goto("/parts");
  await page.waitForURL(/\/sign-in\?return=%2Fparts$/);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await signIn(page, "layla");
  await page.waitForURL("**/parts");
  // What the browser holds is one random word that no program on the page can read.
  const kept = (await page.context().cookies()).filter(({ name }) => name === "__Host-aeris");
  expect(kept).toHaveLength(1);
  expect(kept[0]).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  expect(await page.evaluate(() => document.cookie)).toBe("");

  const second = await page.context().newPage();
  await second.goto("/reports");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(/\/sign-in/);
  await page.goBack();
  await expect(page.locator("main")).not.toContainText("BAT-");
  await second.goto("/reports");
  await second.waitForURL(/\/sign-in/);
});
