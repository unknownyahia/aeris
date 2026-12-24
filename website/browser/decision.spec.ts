import { readFile } from "node:fs/promises";
import { expect, test } from "./aeris";

test("a person decides, says why and what else was possible, everybody finds it later, and somebody carries it out", async ({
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

  // It still sits in its drone. So that one is not ready, and whoever swaps batteries has a to-do until it is out.
  await sami.goto("/");
  const toDo = sami.getByRole("link", { name: "Swap it" });
  await expect(sami.locator(".s-todo, .s-lead").filter({ hasText: code })).toContainText(
    "It has to come out of",
  );
  await toDo.click();
  await sami.waitForURL("**/swap?slot=*");
  const drone = new URL(sami.url()).pathname.replace(/\/swap$/, "");
  await noor.goto(drone);
  await expect(main).toContainText("One thing is open");
  await sami.getByRole("link", { name: "Nothing goes in" }).click();
  await sami.locator(".a-phone-end button").click();
  await expect(sami.getByRole("status")).toContainText(code);
  await noor.reload();
  await expect(main).not.toContainText("One thing is open");
  await sami.goto("/");
  await expect(sami.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(toDo).toHaveCount(0);
});
