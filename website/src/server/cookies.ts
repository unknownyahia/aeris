/** "__Host-" means: only over a safe connection, only for this website, and not for one part of it alone. */
export const cookie = {
  session: "__Host-aeris",
  organisation: "__Host-aeris-organisation",
  /** One for each open sign-in, so two windows do not disturb each other. */
  flow: (state: string) => `__Host-aeris-flow-${state.slice(0, 12)}`,
  flows: "__Host-aeris-flow-",
};
/** Out of reach for scripts, and not sent along when another website posts something to AERIS. */
export const cookieRules = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" };
