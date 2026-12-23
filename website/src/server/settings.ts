import fs from "node:fs";
import path from "node:path";

const folder = process.env.AERIS_SECRETS_FOLDER ?? "/run/secrets";
const kept = new Map<string, string | undefined>();

/** A setting from the environment, or from the file with the same name: "aeris start" hands over passwords as files. */
export function setting(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  if (!kept.has(name)) {
    // Without these words, Next.js puts the whole source of the website into the image.
    const file = path.join(/* turbopackIgnore: true */ folder, name);
    kept.set(
      name,
      fs.existsSync(/* turbopackIgnore: true */ file)
        ? fs.readFileSync(/* turbopackIgnore: true */ file, "utf8").trim()
        : undefined,
    );
  }
  return kept.get(name);
}

/** The same, for settings that AERIS cannot work without. */
export function needSetting(name: string): string {
  const value = setting(name);
  if (!value) throw new Error(`The setting ${name} is missing`);
  return value;
}

const thisComputer = (url: URL) => url.hostname === "localhost" || url.hostname === "127.0.0.1";
/** Web addresses are encrypted. The only exception is this computer itself, where nothing leaves the machine. */
export function safeAddress(text: string): URL {
  const url = new URL(text);
  if (url.username || url.password || url.hash || url.search) throw new Error("An address must be plain");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && thisComputer(url)))
    throw new Error("An address needs https");
  return url;
}
