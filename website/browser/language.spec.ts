import { expect, openPart, signIn, test } from "./aeris";

test("AERIS begins in the language of the browser, and so does the page for the password", async ({
  stranger,
}) => {
  const sami = await stranger({ locale: "ar-QA" });
  await sami.goto("/parts");
  await expect(sami.locator("html")).toHaveAttribute("lang", "ar");
  await sami.getByRole("link", { name: "تسجيل الدخول", exact: true }).click();
  await sami.locator("#username").waitFor();
  await expect(sami.locator("html")).toHaveAttribute("dir", "rtl");
  await signIn(sami, "sami");
  await sami.waitForURL("**/parts");
  await expect(sami.getByRole("heading", { level: 1 })).toContainText("بطارية");
});

test("one press changes the language, on the same page, and it stays", async ({ as }) => {
  const noor = await as("noor");
  await openPart(noor, "BAT-0142");
  const history = `${noor.url()}/history`;
  await noor.goto(history);
  await expect(noor.getByText("Put into").first()).toBeVisible();
  await noor.getByRole("button", { name: "العربية" }).click();
  await expect(noor.locator("html")).toHaveAttribute("lang", "ar");
  expect(noor.url()).toBe(history);
  // Sentences that the backend writes, too.
  await expect(noor.getByText("التركيب في").first()).toBeVisible();
  await noor.goto("/reports");
  await expect(noor.locator("html")).toHaveAttribute("lang", "ar");
  await noor.getByRole("button", { name: "English" }).click();
  await expect(noor.getByRole("heading", { level: 1 })).toContainText("decisions");
});
