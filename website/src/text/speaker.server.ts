import { cache } from "react";
import type { Language } from "./language";

// The language of the request that is answered right now, for the parts of a page that only the server draws. "#speaker" in
// package.json chooses between this file and speaker.client.ts.
const request = cache((): { language: Language } => ({ language: "en" }));

export const language = () => request().language;
/** Called once at the beginning of every page (server/tongue.ts). */
export const speak = (language: Language) => {
  request().language = language;
};
