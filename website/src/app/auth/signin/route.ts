import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { backTo } from "@/server/addresses";
import { go, reason } from "@/server/answers";
import { log } from "@/server/log";
import { cookie, cookieRules, languageFrom } from "@/server/cookies";
import { sessions } from "@/server/all-sessions";
import { currentSession } from "@/server/here";
import { seal } from "@/server/sealed";
import { changeOf, start } from "@/server/sign-in-service";

/**
 * The way to the sign-in service. `return` is the page to come back to. With `change`, a signed-in person changes the
 * own password, second step or name there. The service asks for the password again when signing in was long ago.
 */
export async function GET(request: NextRequest) {
  const back = backTo(request.nextUrl.searchParams.get("return"));
  const change = changeOf(request.nextUrl.searchParams.get("change"));
  // A link on another website shows our own page first, so nobody is signed in without wanting it.
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return go(`/sign-in?return=${encodeURIComponent(back)}`);
  try {
    const session = await currentSession();
    if (session && !change && session.last - Date.now() > 5 * 60_000) return go(back); // already signed in
    // The twelve hours are nearly over. A new day needs a new sign-in, also at the sign-in service.
    if (session && !change) await sessions().end(session.id);
    const { to, flow } = await start(back, languageFrom(request.headers), change);
    const jar = await cookies();
    const open = jar.getAll().filter((c) => c.name.startsWith(cookie.flows));
    for (const old of open.slice(4)) jar.set(old.name, "", { ...cookieRules, maxAge: 0 });
    jar.set(cookie.flow(flow.state), seal(flow, "flow").toString("base64url"), {
      ...cookieRules,
      maxAge: Math.floor((flow.until - Date.now()) / 1000),
    });
    return go(to.href);
  } catch (problem) {
    log.error("Signing in could not begin", { reason: reason(problem) });
    return go(`/sign-in?problem=service&return=${encodeURIComponent(back)}`);
  }
}
