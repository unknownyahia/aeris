// Draws architecture.html by day and by night:  node docs/pictures/draw.mjs
// The browser is that of the tests. Get it once with "npx playwright install chromium" in the folder website.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const here = import.meta.dirname;
const website = path.join(here, "../../website");
const { chromium } = createRequire(path.join(website, "package.json"))("@playwright/test");

// The icons and the sign of AERIS, as the website has them.
const icons = fs.readFileSync(path.join(website, "src/ui/icons.tsx"), "utf8");
const icon = (name) => {
  const line = new RegExp(`^  "?${name}"?:\\s*"([^"]+)"`, "m").exec(icons);
  if (!line) throw new Error(`There is no icon "${name}" in website/src/ui/icons.tsx.`);
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${line[1]}"/></svg>`;
};
const page = fs
  .readFileSync(path.join(here, "architecture.html"), "utf8")
  .replaceAll(/<!--i:([a-z-]+)-->/g, (_, name) => icon(name));

// It stands next to architecture.html for a moment, so its styles and letters are found.
const drawn = path.join(here, "architecture.drawn.html");
fs.writeFileSync(drawn, page);
// Letters stand where they belong, whatever the size of the picture.
const browser = await chromium.launch({ args: ["--font-render-hinting=none"] });
try {
  for (const colorScheme of ["light", "dark"]) {
    const tab = await browser.newPage({ viewport: { width: 1760, height: 1472 }, deviceScaleFactor: 1.5, colorScheme });
    await tab.goto(pathToFileURL(drawn).href);
    await tab.evaluate(() => document.fonts.ready);
    const full = await tab.evaluate(() =>
      [...document.querySelectorAll(".box, .card")]
        .filter((e) => e.scrollHeight > e.clientHeight + 3 || e.scrollWidth > e.clientWidth + 3)
        .map((e) => e.textContent.trim().slice(0, 60)),
    );
    if (full.length) throw new Error(`These words need more room: ${full.join(" | ")}`);
    await tab.screenshot({ path: path.join(here, `architecture-${colorScheme}.png`) });
  }
} finally {
  await browser.close();
  fs.rmSync(drawn);
}
