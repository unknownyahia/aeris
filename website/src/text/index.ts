import { language } from "#speaker";
import { words } from "#words";
import type { Text } from "./en";
import type { Language } from "./language";

/** For the few answers that are no pages, so nobody has said yet which language they speak. */
export const textIn = (language: Language) => words[language]!;
/** Both languages have the same names for everything, so each one says what there is. */
const [names] = Object.values(words);

type Path = readonly string[];
const at = (path: Path, inside: unknown = words[language()]) =>
  path.reduce((here, step) => (here as Record<string, unknown>)[step], inside);
const isGroup = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A part of the texts that looks up each word at the moment when somebody needs it, in the language of whoever reads the page.
 * So a screen can say `const t = text.battery;` once at the top of its file, and one file draws both languages.
 */
function part<T extends object>(path: Path): T {
  const known = at(path, names) as object;
  return new Proxy({} as T, {
    get(_, name) {
      if (typeof name !== "string") return undefined;
      return isGroup((known as Record<string, unknown>)[name]) ? part([...path, name]) : at([...path, name]);
    },
    has: (_, name) => name in known,
    ownKeys: () => Reflect.ownKeys(known),
    getOwnPropertyDescriptor: (_, name) =>
      name in known
        ? {
            configurable: true,
            enumerable: true,
            get: () => (part(path) as Record<PropertyKey, unknown>)[name],
          }
        : undefined,
  });
}

/** Every word that people read, in their language. */
export const text: Text = part<Text>([]);
