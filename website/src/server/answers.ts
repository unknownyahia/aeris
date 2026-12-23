import { needSetting } from "./settings";

export const origin = () => new URL(needSetting("APP_ORIGIN")).origin;
/** The browser says from which website a request comes. Anything that changes something must come from AERIS itself. */
export const fromHere = (request: Request) => request.headers.get("origin") === origin();

const never = { "Cache-Control": "no-store" };
export const go = (path: string) =>
  new Response(null, { status: 303, headers: { ...never, Location: new URL(path, origin()).href } });
export const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: never });

/** The reason for the log. It never holds a token, and the person sees a plain sentence instead. */
export const reason = (problem: unknown) => (problem instanceof Error ? problem.message : "unknown reason");
