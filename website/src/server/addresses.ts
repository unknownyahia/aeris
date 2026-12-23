import { needSetting } from "./settings";

/**
 * The page a person comes back to after signing in. Only a path of this website is accepted, so nobody can build a
 * link that signs people in and then sends them somewhere else.
 */
export function backTo(wanted: string | null | undefined): string {
  if (!wanted || !wanted.startsWith("/") || wanted.startsWith("//") || /[\\\u0000-\u001f]/.test(wanted))
    return "/";
  const url = new URL(wanted, "https://here.invalid");
  if (url.host !== "here.invalid" || /^\/(?:auth|sign-in|health)(?:\/|$)/.test(url.pathname)) return "/";
  return `${url.pathname}${url.search}${url.hash}`.slice(0, 1000);
}

/** AERIS runs on the computer of this person alone. A phone finds nothing at such an address. */
export const isOnThisComputer = () =>
  /^(?:(?:.+\.)?localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i.test(new URL(needSetting("APP_ORIGIN")).hostname);
