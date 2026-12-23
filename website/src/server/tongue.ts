import type { Metadata } from "next";
import { headers } from "next/headers";
import { cache } from "react";
import type { Language } from "@/text/language";
import { speak } from "@/text/speaker.server";
import { languageFrom } from "./cookies";

/**
 * Finds the language of this request, and lets everything speak it that the server draws. Every page and every frame around a
 * page begins with it, because both are drawn at the same time, and neither may wait for the other.
 */
export const tongue = cache(async (): Promise<Language> => {
  const language = languageFrom(await headers());
  speak(language);
  return language;
});

/** The title of a page, in the language of whoever opens it. */
export const titled = (title: () => string) => async (): Promise<Metadata> => {
  await tongue();
  return { title: title() };
};
