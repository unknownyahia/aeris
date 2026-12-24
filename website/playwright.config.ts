import { defineConfig, type PlaywrightTestOptions } from "@playwright/test";

/** Every pair of language, light and size is there once. The windows are as low as people have them, below the bars of the browser. */
const looks: [name: string, use: Partial<PlaywrightTestOptions>][] = [
  [
    "English, a computer, by day",
    { locale: "en-GB", colorScheme: "light", viewport: { width: 1366, height: 657 } },
  ],
  [
    "Arabic, a computer, by night",
    { locale: "ar-QA", colorScheme: "dark", viewport: { width: 1360, height: 900 } },
  ],
  [
    "Arabic, a phone, by day",
    { locale: "ar-QA", colorScheme: "light", viewport: { width: 390, height: 664 } },
  ],
  [
    "English, a small phone, by night",
    { locale: "en-GB", colorScheme: "dark", viewport: { width: 320, height: 640 } },
  ],
];

/**
 * People use AERIS in a real browser (browser/*.spec.ts). The tests add and change things, so they get an AERIS of their own:
 * "./aeris start --check --browser" starts one, runs them and removes it. For writing a test, the one that runs already will do:
 *
 *     AERIS_URL=http://localhost:3206 npm run browser -- search
 */
export default defineConfig({
  testDir: "browser",
  outputDir: "../.aeris/browser",
  reporter: [["list"], ["html", { outputFolder: "../.aeris/reports/browser", open: "never" }]],
  // Each file has its own drones and batteries, so two of them can run at the same time.
  workers: 2,
  // A test that only sometimes works is a mistake, and trying again would hide it.
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: process.env.AERIS_URL,
    viewport: { width: 1360, height: 900 },
    locale: "en-GB",
    timezoneId: "Asia/Qatar",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // The drone in space, also on a computer without a graphics card.
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  projects: [
    { name: "People", testIgnore: ["pages.spec.ts", "too-much.spec.ts"] },
    // The first picture of a drone in space is the last one of its drawing, and nothing moves while somebody measures.
    ...looks.map(([name, use]) => ({
      name,
      testMatch: "pages.spec.ts",
      use: { ...use, contextOptions: { reducedMotion: "reduce" as const } },
    })),
    // Here people ask more than AERIS answers in a minute. So these tests come last, when nobody else needs an answer.
    {
      name: "Too much",
      testMatch: "too-much.spec.ts",
      dependencies: ["People", ...looks.map(([name]) => name)],
    },
  ],
});
