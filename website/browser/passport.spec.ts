import { readFile } from "node:fs/promises";
import { expect, openPart, test } from "./aeris";

test("the battery passport says what is known, and leaves in both official forms", async ({ as }) => {
  const noor = await as("noor");
  const battery = await openPart(noor, "BAT-0142");
  await noor.getByRole("link", { name: "EU battery passport" }).click();
  await noor.waitForURL(`**${battery}/passport`);
  await expect(noor.locator("main")).toContainText(/\d+ of 47 facts|facts known/);
  const file = async (name: string) => {
    const [download] = await Promise.all([
      noor.waitForEvent("download"),
      noor.getByRole("link", { name }).click(),
    ]);
    return JSON.parse(await readFile(await download.path(), "utf8"));
  };
  const shell = await file("Official forms");
  expect(shell.assetAdministrationShells).toHaveLength(1);
  // Seven forms, and one that would be empty stays at home.
  expect(shell.submodels.length).toBeGreaterThanOrEqual(6);
  const linked = await file("Linked data");
  expect(linked["@context"]).toBeTruthy();
});
