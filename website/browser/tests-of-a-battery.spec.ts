import { expect, openPart, test } from "./aeris";

test("a test becomes a result at once, and a slip is put right without losing it", async ({ as }) => {
  const sami = await as("sami");
  const battery = await openPart(sami, "BAT-0147");
  await sami.getByRole("link", { name: "Add a test" }).click();
  await sami.waitForURL("**/test");
  const typed = {
    DISCHARGE_CAPACITY: "3.37", // the point stands in the wrong place
    UNCERTAINTY: "0.4",
    DISCHARGE_ENERGY: "1746",
    DISCHARGE_CURRENT: "8.2",
    CUTOFF_VOLTAGE: "42",
    CYCLE_COUNT: "160",
    TEMPERATURE_START: "22",
    TEMPERATURE_MAX: "31",
  };
  for (const [id, value] of Object.entries(typed)) await sami.locator(`#${id}`).fill(value);
  await sami.getByRole("button", { name: "Save test" }).click();
  await expect(sami.getByText("Saved: 3.4")).toBeVisible();

  await sami.getByRole("link", { name: "Correct this test" }).click();
  await expect(sami.locator("#DISCHARGE_CAPACITY")).toHaveValue("3.37");
  await sami.locator("#DISCHARGE_CAPACITY").fill("33.7");
  await expect(sami.locator("#slip"), "AERIS guesses the reason").toHaveValue("point");
  await sami.locator("button[form=correct]").click();
  await expect(sami.getByText("Now it is 33.7 Ah ± 0.4")).toBeVisible();

  await sami.goto(battery);
  const main = sami.locator("main");
  await expect(main).toContainText("33.7 ± 0.4 Ah");
  await expect(main.locator("s").first(), "the wrong value stays, crossed out").toHaveText(/3\.37 Ah/);
  await sami.goto(`${battery}/history`);
  await expect(main).toContainText("The decimal point was wrong");
  await expect(main).toContainText("History intact");
});

test("an impossible value is refused before it is sent, in words", async ({ as }) => {
  const sami = await as("sami");
  await openPart(sami, "BAT-0143");
  await sami.getByRole("link", { name: "Add a test" }).click();
  await sami.locator("#DISCHARGE_CAPACITY").fill("a lot");
  await sami.getByRole("button", { name: "Save test" }).click();
  await expect(sami.getByText("Type the capacity")).toBeVisible();
  await expect(sami.locator("#DISCHARGE_CAPACITY")).toBeFocused();
});

test("an auditor sees everything and can change nothing", async ({ as }) => {
  const omar = await as("omar");
  const battery = await openPart(omar, "BAT-0142");
  await expect(omar.getByRole("link", { name: "EU battery passport" })).toBeVisible();
  for (const name of ["Add a test", "Decide", "Correct", "Share"])
    await expect(omar.getByRole("link", { name, exact: true })).toHaveCount(0);
  // Not by the address either.
  await omar.goto(`${battery}/test`);
  await expect(omar.locator("main form")).toHaveCount(0);
});
