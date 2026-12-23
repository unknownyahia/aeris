import { expect, openPart, test } from "./aeris";

test("another organisation sees nothing, until the owner lets it in, and only as long as that", async ({
  as,
  complaints,
}) => {
  const [noor, hana] = [await as("noor"), await as("hana")];
  const battery = await openPart(noor, "BAT-0164");
  const look = async () => (await hana.goto(battery))?.status();
  expect(await look(), "a battery of somebody else does not exist").toBe(404);

  await noor.goto(`${battery}/share`);
  await noor.getByRole("radio", { name: /Al Wakra Drone Repair/ }).check();
  await noor.locator("#purpose").fill("A second opinion on the capacity");
  await noor.locator("main form button[type=submit]").click();
  const end = noor.getByRole("button", { name: "End it for Al Wakra Drone Repair" });
  await expect(end).toBeVisible();
  expect(await look()).toBe(200);
  await expect(hana.getByRole("heading", { level: 1 })).toContainText("BAT-0164");
  await expect(hana.locator("main"), "and not in which drone it flies").not.toContainText(/AX-\d+/);

  await end.click();
  await expect(end).toHaveCount(0);
  expect(await look()).toBe(404);
  complaints.length = 0; // The browser itself reports each 404.
});
