import { expect, expectGood, test } from "./aeris";

test("a battery model comes in with the words of its maker, and a change says what was there before", async ({
  as,
}) => {
  const layla = await as("layla");
  await layla.goto("/models/new");
  const save = layla.getByRole("button", { name: "Save the model" });
  await save.click();
  await expect(layla.locator("#maker"), "the first thing that is missing").toBeFocused();
  const code = `TR-${Date.now() % 100_000}`;
  await layla.locator("#maker").fill("Tarn");
  await layla.locator("#code").fill(code);
  await layla.locator("#docs-0-name").fill("Data sheet");
  await layla.locator("#docs-0-url").fill("https://tarn.example/data-sheet.pdf");
  const values = [
    ["nominalVoltageV", "44.4", "44.4 V, 12S"],
    ["ratedCapacityAh", "16,000", "16 Ah"],
    ["massKg", "4,2", "4.2 kg"],
  ];
  for (const [field, value, words] of values) {
    await layla.locator(`#${field}`).fill(value);
    await layla.locator(`#${field}-words`).fill(words);
    await layla.locator(`#${field}-page`).fill("1");
  }
  await layla.locator("#chemistry").selectOption("LIPO");
  await layla.locator("#chemistry-words").fill("Lithium polymer");
  await expect(layla.locator("main")).toContainText("16,000 looks like milliampere-hours (mAh)");
  await layla.getByRole("button", { name: "Use 16 Ah" }).click();
  await save.click();
  await layla.waitForURL(/\/models\/[0-9a-f-]{36}$/);
  const main = layla.locator("main");
  await expect(main).toContainText("4.2 kg");

  await layla.getByRole("link", { name: "Change", exact: true }).click();
  await layla.waitForURL("**/edit");
  await layla.locator("#massKg").fill("4.4");
  await layla.locator("#massKg-words").fill("4.4 kg with the plug");
  await expectGood(layla);
  await save.click();
  await layla.waitForURL(/\/models\/[0-9a-f-]{36}$/);
  await expect(main).toContainText("Weight: 4.2 kg before");
  await expectGood(layla);
});
