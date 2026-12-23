import { isLanguage, wished, type Language } from "@/text/language";

/** "__Host-" means: only over a safe connection, only for this website, and not for one part of it alone. */
export const cookie = {
  session: "__Host-aeris",
  organisation: "__Host-aeris-organisation",
  language: "__Host-aeris-language",
  /** One for each open sign-in, so two windows do not disturb each other. */
  flow: (state: string) => `__Host-aeris-flow-${state.slice(0, 12)}`,
  flows: "__Host-aeris-flow-",
};
/** Out of reach for scripts, and not sent along when another website posts something to AERIS. */
export const cookieRules = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" };

/** The language of whoever asks: the chosen one, and before anybody has chosen, that of the browser. */
export function languageFrom(headers: Pick<Headers, "get">): Language {
  const chosen = new RegExp(`(?:^|;\\s*)${cookie.language}=(\\w+)`).exec(headers.get("cookie") ?? "")?.[1];
  return isLanguage(chosen) ? chosen : wished(headers.get("accept-language"));
}
