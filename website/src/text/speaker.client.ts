import { createContext, use } from "react";
import type { Language } from "./language";

/** The layout says it once for the whole page. */
export const Spoken = createContext<Language>("en");

/**
 * The language of the page, for everything that also runs in the browser. There, the page itself says it, so an event or a
 * timer can ask too. On the server, many pages are drawn at the same time, and only React knows which one this is.
 */
export const language = (): Language =>
  typeof document === "undefined"
    ? // eslint-disable-next-line react-hooks/rules-of-hooks -- `use` may be called anywhere while something is drawn
      use(Spoken)
    : document.documentElement.lang === "ar"
      ? "ar"
      : "en";
