import { cookies } from "next/headers";
import { answer, fromHere, go, reason } from "@/server/answers";
import { log } from "@/server/log";
import { cookie, cookieRules } from "@/server/cookies";
import { sessions } from "@/server/all-sessions";
import { sha256 } from "@/server/sealed";

/** Ends the session here and at the sign-in service. The page /sign-in?left then tells the other windows. */
export async function POST(request: Request) {
  if (!fromHere(request)) return answer({ error: "This request does not come from AERIS" }, 403);
  const jar = await cookies();
  const word = jar.get(cookie.session)?.value;
  jar.set(cookie.session, "", { ...cookieRules, maxAge: 0 });
  try {
    if (word) await sessions().end(sha256(word));
  } catch (problem) {
    // Without the database the row stays until its time is over, so the person must know.
    log.error("A session could not be ended", { reason: reason(problem) });
    return go("/sign-in?problem=service");
  }
  const left = go("/sign-in?left");
  // Nothing that a page kept in this browser stays for the next person. Only what somebody else has written on this phone
  // still has to go out. Then the page itself has taken away the rest (src/ui/sign-out.tsx).
  const form = await request.formData().catch(() => null);
  if (form?.get("keep") !== "others") left.headers.set("Clear-Site-Data", '"storage"');
  return left;
}
