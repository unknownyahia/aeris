import { ar } from "./ar";
import { en, type Text } from "./en";
import type { Language } from "./language";

/** The server draws pages in both languages. "#words" in package.json gives a browser words.browser.ts instead. */
export const words: Partial<Record<Language, Text>> = { en, ar };
