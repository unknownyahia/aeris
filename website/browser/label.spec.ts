import type { Page } from "@playwright/test";
import { expect, openPart, signIn, test } from "./aeris";

/** The address that the code on the sticker holds. It stands in the passport of the battery too. */
async function addressOf(page: Page, battery: string) {
  await page.goto(`${battery}/passport`);
  return new URL((await page.locator("#fact-47 .a-code").textContent())!.trim()).pathname;
}

test("a stranger reads what the maker says, without any program, and nothing about this battery", async ({
  as,
  stranger,
}) => {
  const noor = await as("noor");
  const address = await addressOf(noor, await openPart(noor, "BAT-0142"));
  expect(address).toMatch(/\/p\/[0-9A-Z]{26}$/i);

  const eve = await stranger({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  let weight = 0;
  eve.on("response", async (answer) => {
    const { responseBodySize } = await answer
      .request()
      .sizes()
      .catch(() => ({ responseBodySize: 0 }));
    weight += responseBodySize;
  });
  await eve.goto(address);
  const main = eve.locator("main");
  await expect(main).toContainText("This is what the maker says");
  await expect(main).toContainText("41 Ah");
  await expect(main).not.toContainText(/BAT-0142|HT-88213|83|Doha/);
  expect(weight, "it opens with a weak signal").toBeLessThan(100 * 1024);
  await eve.getByRole("button", { name: "العربية" }).click();
  await expect(eve.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(main).toContainText("هذه هي بيانات الشركة المصنّعة");
  expect(new URL(eve.url()).pathname).toBe(address);
});

test("whoever may see the battery signs in there and stands in front of it", async ({ as, stranger }) => {
  const noor = await as("noor");
  const battery = await openPart(noor, "BAT-0142");
  const address = await addressOf(noor, battery);
  const sami = await stranger({ viewport: { width: 390, height: 844 } });
  await sami.goto(address);
  await sami.getByRole("link", { name: "Sign in to see more" }).click();
  await sami.getByRole("link", { name: "Sign in", exact: true }).click();
  await signIn(sami, "sami");
  await sami.waitForURL(`**${battery}`);
});

test("a lost label opens nothing any more", async ({ as, stranger }) => {
  const noor = await as("noor");
  const battery = await openPart(noor, "BAT-0151");
  const old = await addressOf(noor, battery);
  await noor.goto(`${battery}/label`);
  await noor.getByRole("button", { name: "Make a new label" }).click();
  await noor.getByRole("radio", { name: "It is lost" }).check();
  await noor.locator("main form button[type=submit]").click();
  await expect(noor.getByText("The new label is ready")).toBeVisible();
  expect(await addressOf(noor, battery)).not.toBe(old);
  const eve = await stranger();
  await eve.goto(old);
  await expect(eve.locator("main")).toContainText("This label is not in use");
});
