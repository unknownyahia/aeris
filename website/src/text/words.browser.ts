import type { Text } from "./en";
import type { Language } from "./language";

/** A browser shows one language, so it loads only the words of this one: a sixth of all that a page needs to run. */
export const words: Partial<Record<Language, Text>> =
  document.documentElement.lang === "ar"
    ? { ar: (await import("./ar")).ar }
    : { en: (await import("./en")).en };
