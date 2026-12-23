import { expect, openDrone, test } from "./aeris";

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

test("a swap without a signal waits on the phone, and goes out once when the signal is back", async ({
  as,
  complaints,
}) => {
  const sami = await as("sami", phone);
  const drone = await openDrone(sami, "AX-01");
  await sami.goto(`${drone}/swap?slot=BATTERY_PRIMARY`);
  const shelf = sami.locator(".s-pick li").first();
  const next = (await shelf.locator("strong").first().innerText()).trim();
  await shelf.getByRole("link").click();
  await sami.waitForURL(/in=/);
  await sami.waitForLoadState("networkidle");

  await sami.context().setOffline(true);
  await sami.locator(".a-phone-end button").click();
  await expect(sami.getByText("No signal here").first()).toBeVisible();
  await sami.context().setOffline(false);
  complaints.length = 0; // The browser itself reports that the signal was gone.

  // Nobody presses anything. The phone tries again by itself.
  const noor = await as("noor");
  await expect(async () => {
    await noor.goto(drone);
    await expect(noor.locator("main")).toContainText(next, { timeout: 500 });
  }).toPass({ timeout: 45_000 });
  await noor.goto(`${drone}/history`);
  await expect(noor.locator("main tr", { hasText: `${next} in` }), "it counts once").toHaveCount(1);
});

test("without a camera, the letters next to the code do the same", async ({ as }) => {
  const sami = await as("sami", phone);
  await sami.goto("/scan");
  await sami.getByRole("link", { name: /Type/ }).click();
  await sami.locator("#code").fill("bat 0142");
  await sami.getByRole("button", { name: /Find/ }).click();
  await sami.waitForURL(/\/(?:scan|parts)\/[0-9a-f-]{36}/);
  await expect(sami.getByText("BAT-0142").first()).toBeVisible();
});
