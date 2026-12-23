import { readFile } from "node:fs/promises";
import { expect, test } from "./aeris";

test("a person decides, says why and what else was possible, and everybody finds it later", async ({
  as,
}) => {
  const noor = await as("noor");
  await noor.goto("/");
  await noor.getByRole("link", { name: "Decide now" }).click();
  await noor.waitForURL("**/decide");
  const code = (await noor.getByRole("heading", { level: 1 }).textContent())!.match(/BAT-\d+/)![0];
  const save = noor.locator("main form button[type=submit]");
  await save.click();
  await expect(noor.getByText("Choose what happens to it first.")).toBeVisible();
  await noor.getByText("Reuse it elsewhere").click();
  const why = `Strong enough for the ground power unit, ${Date.now()}`;
  await noor.locator("#reason").fill(why);
  await save.click();
  await expect(noor.getByText("Tick what else was possible")).toBeVisible();
  await noor.locator(".s-chip", { hasText: "Repair" }).click();
  await noor.keyboard.type("A repair costs more than a new battery.");
  await save.click();
  await noor.getByRole("link", { name: "Look at this decision" }).click();
  const main = noor.locator("main");
  await expect(main).toContainText(why);
  await expect(main).toContainText("A repair costs more than a new battery.");
  await expect(main).toContainText("What was known on that day");

  // A colleague may see it differently, and does not decide.
  const sami = await as("sami");
  await sami.goto(new URL(noor.url()).pathname);
  await expect(sami.getByText("Say how it went")).toHaveCount(0);
  await sami.getByRole("button", { name: "I see it differently" }).click();
  await sami.locator("#opinion").fill("Two cells are weak. A shop can replace them.");
  await sami.locator("main form button[type=submit]").click();
  await expect(sami.getByText("Two cells are weak.").first()).toBeVisible();

  await noor.goto("/reports");
  await expect(main).toContainText(code);
  const [file] = await Promise.all([
    noor.waitForEvent("download"),
    noor.getByRole("link", { name: "Decisions and outcomes" }).click(),
  ]);
  expect(await readFile(await file.path(), "utf8")).toContain(why);
});
