import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { go, reason } from "@/server/answers";
import { log } from "@/server/log";
import { cookie, cookieRules } from "@/server/cookies";
import { sessions } from "@/server/all-sessions";
import { unseal } from "@/server/sealed";
import { finish, SignInRefused, type Flow } from "@/server/sign-in-service";

/** The person comes back from the sign-in service with a code. */
export async function GET(request: NextRequest) {
  const jar = await cookies();
  const name = cookie.flow(request.nextUrl.searchParams.get("state") ?? "");
  const saved = jar.get(name)?.value;
  let back = "/";
  try {
    if (!saved) throw new SignInRefused("This browser did not begin to sign in, or that was long ago");
    jar.set(name, "", { ...cookieRules, maxAge: 0 });
    const flow = unseal<Flow>(Buffer.from(saved, "base64url"), "flow");
    back = flow.back;
    if (flow.until < Date.now()) throw new SignInRefused("Signing in took too long");
    const { account, tokens } = await finish(request.nextUrl.search, flow);
    const word = await sessions().begin(account, tokens, jar.get(cookie.session)?.value);
    // No time limit in the browser: the cookie goes when the browser closes, the session ends on the server.
    jar.set(cookie.session, word, cookieRules);
    const changed = request.nextUrl.searchParams.get("kc_action_status");
    if (!changed) return go(back);
    return go(`${back.split(/[?#]/)[0]}?news=${changed === "success" ? "changed" : "nothing"}`);
  } catch (problem) {
    log.error("Signing in did not work", { reason: reason(problem) });
    const kind = problem instanceof SignInRefused ? "again" : "service";
    return go(`/sign-in?problem=${kind}&return=${encodeURIComponent(back)}`);
  }
}
