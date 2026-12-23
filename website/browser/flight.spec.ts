import { expect, openDrone, test } from "./aeris";
import type { Page } from "@playwright/test";

/** Where the drone is on this page: east, south, height and heading. */
const place = (page: Page) =>
  page
    .locator(".t-flight")
    .evaluate((flight) =>
      ["--east", "--south", "--height", "--heading"]
        .map((name) => Number((flight as HTMLElement).style.getPropertyValue(name)).toFixed(1))
        .join(" "),
    );

test("Sami flies a simulated drone, and Noor sees the same and can stop it, even without 3D", async ({
  as,
  complaints,
}) => {
  test.setTimeout(180_000);
  const [sami, noor] = [await as("sami"), await as("noor")];
  // Two drones in space at the same time are too much for a computer without a graphics card. So Noor has a browser that
  // cannot draw in space, and nothing that she needs may be missing.
  await noor.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: []) {
      return /webgl/.test(kind) ? null : get.call(this, kind as "2d", ...more);
    } as typeof get;
  });
  const drone = await openDrone(sami, "AX-05");
  await noor.goto(drone);
  await sami.goto(`${drone}/flight`);
  await expect(sami.getByText("Simulated").first()).toBeVisible();
  const [land, takeOff] = ["Land", /Take off/].map((name) => sami.getByRole("button", { name }));
  // A test that failed before may have left it in the air.
  await expect(land.or(takeOff)).toBeVisible();
  if (await land.isVisible()) await land.click();
  await takeOff.click({ timeout: 40_000 });
  await expect(sami.getByRole("status")).toContainText("It keeps its place");
  // The page of the drone knows it at the same moment, without a reload.
  await expect(noor.getByText("It is in the air")).toBeVisible();
  await noor.getByRole("link", { name: "Watch" }).click();
  await noor.waitForURL("**/flight");

  await sami.keyboard.down("ArrowUp");
  await expect(noor.getByRole("status")).toContainText("Sami Haddad steers it");
  await sami.waitForTimeout(1500);
  await sami.keyboard.up("ArrowUp");
  // On a slow computer, AERIS has not heard from the pilot for three seconds before, and says that nobody steers any more.
  await expect(sami.getByRole("status")).toContainText("keeps its place");
  await expect(async () => expect(await place(noor)).toBe(await place(sami))).toPass();

  await noor.getByRole("button", { name: "Stop" }).click();
  await expect(sami.getByRole("status")).toContainText("Stopped");
  const stopped = await place(sami);
  await sami.keyboard.press("ArrowUp"); // nobody steers a drone that somebody has stopped
  await sami.waitForTimeout(700);
  expect(await place(sami)).toBe(stopped);

  await sami.getByRole("button", { name: "Go on" }).click();
  await land.click();
  await expect(sami.getByText("It was in the air for")).toBeVisible({ timeout: 40_000 });
  // The battery remembers the flight, and that it never happened outside.
  await sami.getByRole("link", { name: /The history of/ }).click();
  await expect(sami.getByText(/Simulated flight/).first()).toBeVisible();
  const others = complaints.filter((words) => !/WebGL/.test(words));
  complaints.splice(0, Infinity, ...others);
});

test("a drone in space shows what is in it, and its parts can be lifted out", async ({ as }) => {
  const noor = await as("noor");
  await openDrone(noor, "AX-07");
  const battery = noor.getByRole("button", { name: /Battery, BAT-\d+/ });
  await battery.click({ timeout: 40_000 });
  const about = noor.locator(".t-card");
  await expect(about).toContainText(/BAT-\d+/);
  await about.getByRole("link", { name: "Open" }).click();
  await expect(noor.getByRole("heading", { level: 1 })).toContainText("BAT-");
});
