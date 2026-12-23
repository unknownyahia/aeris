// The pages where people type their password belong to the sign-in service (deploy/sign-in). They borrow the colours, the
// letters and the picture of the website, and here both are compared.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frontend, load, show } from "./load.mjs";

const theme = path.join(frontend, "../deploy/sign-in");
const read = (file) => fs.readFileSync(path.join(theme, file), "utf8");
const messages = (language) =>
  new Map(
    read(`theme/login/messages/messages_${language}.properties`)
      .split("\n")
      .filter((line) => /^\w+=/.test(line))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );
const css = read("theme/login/resources/css/sign-in.css");

test("every font that the styles of the website name is there, because one that is missing spoils them all", () => {
  const tokens = fs.readFileSync(path.join(frontend, "src/ui/tokens.css"), "utf8");
  const fonts = new Set([...tokens.matchAll(/var\((--font-[\w-]+)\)/g)].map(([, name]) => name));
  assert.ok(fonts.size >= 4);
  for (const name of fonts) assert.match(css, new RegExp(`${name}: `), name);
  const copied = read("Dockerfile");
  for (const [, file] of css.matchAll(/url\("\.\.\/fonts\/([\w-]+\.woff2)"\)/g)) {
    assert.ok(copied.includes(`src/ui/fonts/${file} `), `${file} is not copied`);
    assert.ok(fs.existsSync(path.join(frontend, "src/ui/fonts", file)), file);
  }
});
/** The words on the plate of the battery, by their names in the messages of the sign-in service. */
const plate = {
  what: "aerisPlateWhat",
  model: "aerisPlateModel",
  capacity: "aerisPlateCapacity",
  voltage: "aerisPlateVoltage",
  weight: "aerisPlateWeight",
  serial: "aerisPlateSerial",
};
test("the battery is the one of the website, and its plate speaks both languages", () => {
  const { PackDrawing } = load("screens/PackDrawing.tsx");
  const [{ en }, { ar }] = [load("text/en.ts"), load("text/ar.ts")];
  let ours = show(PackDrawing).html.replace(
    / role="img" aria-label="[^"]*"/,
    ' aria-hidden="true" focusable="false"',
  );
  for (const [name, key] of Object.entries(plate)) {
    assert.equal(ours.split(`>${en.battery.plate[name]}<`).length, 2, name);
    ours = ours.replace(`>${en.battery.plate[name]}<`, `>\${msg("${key}")}<`);
    assert.equal(messages("en").get(key), en.battery.plate[name]);
    assert.equal(messages("ar").get(key), ar.battery.plate[name]);
  }
  const file = "theme/login/battery.ftl";
  const [comment] = read(file).split("\n");
  // AERIS_WRITE=yes node --experimental-strip-types --test tests/sign-in-pages.test.mjs
  if (process.env.AERIS_WRITE === "yes") fs.writeFileSync(path.join(theme, file), `${comment}\n${ours}\n`);
  assert.ok(read(file) === `${comment}\n${ours}\n`, `${file} shows another battery. Write it again`);
});
test("whatever these pages say in English, they say in Arabic", () => {
  const [english, arabic] = [messages("en"), messages("ar")];
  assert.deepEqual([...arabic.keys()].sort(), [...english.keys()].sort());
  for (const [key, words] of arabic) assert.ok(/[\u0600-\u06ff]/.test(words) || words === "AERIS", key);
});
