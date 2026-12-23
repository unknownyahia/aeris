import { readFile } from "node:fs/promises";
import { expect, expectGood, test } from "./aeris";

test("a table with tests is looked at row by row, comes in as a whole, and goes back as a whole", async ({
  as,
}) => {
  const sami = await as("sami");
  await sami.goto("/parts/import");
  const download = sami.waitForEvent("download");
  await sami.locator("main a[href='/parts/import/template']").click();
  const table = await readFile(await (await download).path());

  await sami.locator("#sourceId").selectOption({ label: "Bench 1" });
  await sami.locator("#file").setInputFiles({ name: "bench-1.csv", mimeType: "text/csv", buffer: table });
  await sami.locator("main form button[type=submit]").click();
  await sami.waitForURL(/\/parts\/import\/[0-9a-f-]{36}$/);
  // New, known already, and not added. The table to try has the mistakes that happen to everybody.
  const counts = sami.locator(".a-tally strong");
  await expect(counts).toHaveText(["6", "1", "5"]);
  await expect(sami.locator("main")).toContainText("Did you mean");
  await expectGood(sami);

  await sami.getByRole("button", { name: "Add 6 tests" }).click();
  await expect(sami.getByRole("heading", { level: 1 })).toHaveText(/^Six tests came from this file/);
  await sami.getByRole("button", { name: "Take back 6 tests" }).click();
  await sami.getByText("Wrong device").click();
  await sami.locator("main form button[type=submit]").click();
  await expect(sami.getByRole("heading", { level: 1 })).toHaveText("This file was taken back");
  await expectGood(sami);

  // Nothing is gone: the battery still tells about it.
  await sami.locator("main tbody").getByRole("link", { name: "BAT-0160" }).first().click();
  await expect(sami.locator("main")).toContainText("Import taken back: Wrong device");
});
