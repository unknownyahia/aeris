// What every test in a real browser needs: the people of the sample data, and an eye on what goes wrong in the browser.
import { readdirSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type BrowserContextOptions, type Page } from "@playwright/test";

/** Owner, fleet manager, technician, assessor and auditor of Doha Agri Drones, and the owner of a repair shop. */
export type Name = "khalid" | "noor" | "sami" | "layla" | "omar" | "hana";
type Account = { username: string; password: string };
type State = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;

async function accounts(): Promise<Account[]> {
  if (process.env.AERIS_PEOPLE) return JSON.parse(process.env.AERIS_PEOPLE);
  const { system } = await import("../../tools/lib/system.mjs");
  return system(process.cwd().replace(/[\\/]website$/, "")).people();
}
/** Types the name and the password into the page of the sign-in service. */
export async function signIn(page: Page, name: Name) {
  const account = (await accounts()).find(({ username }) => username === name);
  if (!account) throw new Error(`There is no ${name}. Is this an AERIS with sample data?`);
  await page.locator("#username").fill(account.username);
  await page.locator("#password").fill(account.password);
  await page.locator("[type=submit]").click();
}

type Open = (options?: BrowserContextOptions) => Promise<Page>;
type Fixtures = {
  /** A page of somebody who is signed in. */
  as: (name: Name, options?: BrowserContextOptions) => Promise<Page>;
  /** A page of somebody without an account. */
  stranger: Open;
  /** What a page said to its console. A test that expects trouble takes it out again. */
  complaints: string[];
};
type OfWorker = {
  door: (name: Name) => Promise<State>;
  /** The address of a page of the website, such as "/decisions/[id]". */
  addresses: (page: string) => Promise<string>;
};
export const test = base.extend<Fixtures, OfWorker>({
  // Everybody signs in once, and the browser keeps the cookie.
  door: [
    async ({ browser }, give) => {
      const open = new Map<Name, Promise<State>>();
      const enter = async (name: Name) => {
        const context = await browser.newContext({ baseURL: process.env.AERIS_URL });
        const page = await context.newPage();
        await page.goto("/auth/signin?return=/settings/account");
        await signIn(page, name);
        await page.waitForURL("**/settings/account");
        const state = await context.storageState();
        await context.close();
        return state;
      };
      await give((name) => {
        if (!open.has(name)) open.set(name, enter(name));
        return open.get(name)!;
      });
    },
    { scope: "worker" },
  ],
  addresses: [
    async ({ browser, door }, give) => {
      const known = new Map<string, Promise<string>>();
      const find = async (page: string) => {
        const context = await browser.newContext({
          baseURL: process.env.AERIS_URL,
          storageState: await door("khalid"),
        });
        const address = await wayTo(await context.newPage(), page);
        await context.close();
        return address;
      };
      await give((page) => {
        if (!known.has(page)) known.set(page, find(page));
        return known.get(page)!;
      });
    },
    { scope: "worker" },
  ],
  complaints: async ({}, give) => {
    const complaints: string[] = [];
    await give(complaints);
    expect(complaints, "what the browser complained about").toEqual([]);
  },
  stranger: async ({ browser, complaints }, give) => {
    await give(async (options) => {
      const context = await browser.newContext(options);
      context.on("weberror", (problem) => complaints.push(`${problem.error()}`));
      context.on("console", (message) => {
        // On the page behind a label no program runs, and the browser reports each one that it did not run.
        const refused = /script-src 'none'/.test(message.text()) && /\/p\//i.test(message.location().url);
        if (message.type() === "error" && !refused)
          complaints.push(`${message.text()} (${message.location().url})`);
      });
      return context.newPage();
    });
  },
  as: async ({ stranger, door }, give) => {
    await give(async (name, options) => stranger({ ...options, storageState: await door(name) }));
  },
});
export { expect };

/**
 * For every wait on a page with a drone in space. Without a graphics card, its first picture takes seconds, and until then the
 * page answers nobody.
 */
export const inSpace = { timeout: 40_000 };

export const folder = path.resolve(__dirname, "../src/app/(aeris)");
/** Every page, such as "/drones/[id]/edit". They stand in the folders of the website, so a new one is tried without telling anybody. */
export const pages = readdirSync(folder, { recursive: true, encoding: "utf8" })
  .filter((file) => path.basename(file) === "page.tsx")
  .map((file) => `/${path.dirname(file).split(path.sep).join("/")}`.replace(/^\/\.$/, "/"))
  // Tested in pages.spec.ts, organisations.spec.ts and file-with-tests.spec.ts. And /ui is only for building AERIS.
  .filter(
    (page) =>
      !["/[...nothing]", "/join/[secret]", "/parts/import/[id]", "/ui", "/ui/[screen]"].includes(page),
  )
  .sort();

/** Where a link to a page stands whose address holds an id. */
const linkOn: Record<string, string> = {
  "/decisions/[id]": "/reports",
  "/drones/[id]": "/fleet?search=AX-07",
  "/drones/models/[id]": "/settings/models",
  "/lessons/[id]": "/reports",
  // The type plate on the page of a battery. This model belongs to Doha Agri Drones, so somebody may change it.
  "/models/[id]": "/parts/[id]",
  "/parts/[id]": "/parts/all?search=BAT-0142",
  "/parts/[id]/results/[result]": "/parts/[id]",
  "/parts/[id]/tests/[test]/correct": "/parts/[id]",
  "/scan/[part]": "/scan/type?code=BAT-0142",
  "/settings/people/[member]": "/settings/people",
  "/work/[id]": "/",
};
async function wayTo(page: Page, route: string): Promise<string> {
  const on = linkOn[route];
  if (!on) {
    if (!route.includes("[")) return route;
    const [, above, last] = route.match(/^(.*)\/([^/]+)$/)!;
    if (last.startsWith("["))
      throw new Error(`On which page does a link to ${route} stand? Say it in linkOn.`);
    return `${await wayTo(page, above)}/${last}`;
  }
  const answer = await page.goto(on.includes("[") ? await wayTo(page, on) : on);
  expect(answer?.status(), page.url()).toBe(200);
  const links = await page.evaluate(() => [
    location.href,
    ...Array.from(document.links, (link) => link.href),
  ]);
  const pattern = new RegExp(`^${route.replace(/\[\w+\]/g, "[0-9a-f-]{36}")}$`);
  const found = links.map((link) => new URL(link).pathname).find((address) => pattern.test(address));
  if (!found) throw new Error(`No link on ${page.url()} leads to ${route}.`);
  return found;
}

/** Opens the page of a battery or a motor, and gives its address. */
export async function openPart(page: Page, code: string): Promise<string> {
  await page.goto(`/parts/all?search=${code}`);
  await page.getByRole("link", { name: code, exact: true }).click();
  await page.waitForURL(/\/parts\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname;
}
export async function openDrone(page: Page, code: string): Promise<string> {
  await page.goto(`/fleet?search=${code}`);
  await page.getByRole("link", { name: code, exact: true }).click();
  await page.waitForURL(/\/drones\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname;
}

/** Everybody can use this page: it fits on the screen, has one title, and a screen reader and a keyboard get along with it. */
export async function expectGood(page: Page) {
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText(/undefined|NaN|Invalid Date|\[object/);
  const [wide, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(wide, `${page.url()} is wider than the screen`).toBeLessThanOrEqual(screen);
  // A bar that sticks to the bottom covers a part of the page until somebody scrolls. So the window is as high as the page.
  const size = page.viewportSize()!;
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  if (height > size.height) await page.setViewportSize({ ...size, height });
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  await page.setViewportSize(size);
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(" ")).join(", ")}`),
    `${page.url()} for everybody`,
  ).toEqual([]);
}
