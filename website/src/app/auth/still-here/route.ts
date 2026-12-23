import { answer, fromHere } from "@/server/answers";
import { sessions } from "@/server/all-sessions";
import { currentSession } from "@/server/here";
import { stateOf, type Session } from "@/server/sessions";

const say = (session: Session | null) =>
  session ? answer(stateOf(session)) : answer({ left: 0, final: false }, 401);

/** How long the session still lasts. Asking changes nothing. */
export async function GET() {
  return say(await currentSession());
}
/** The person did something: the hour begins again. */
export async function POST(request: Request) {
  if (!fromHere(request)) return answer({ error: "This request does not come from AERIS" }, 403);
  const session = await currentSession();
  return say(session && (await sessions().seen(session)));
}
