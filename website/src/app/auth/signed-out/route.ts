import { errors } from "jose";
import { answer, reason } from "@/server/answers";
import { log } from "@/server/log";
import { sessions } from "@/server/all-sessions";
import { SignInRefused, whoLeft } from "@/server/sign-in-service";

/** The sign-in service says that somebody signed out elsewhere. Its signature is the proof, there is no cookie. */
export async function POST(request: Request) {
  try {
    const token = (await request.formData()).get("logout_token");
    if (typeof token !== "string") throw new SignInRefused("There is no logout_token");
    await sessions().endElsewhere(await whoLeft(token));
    return answer({});
  } catch (problem) {
    log.error("A sign-out message was not accepted", { reason: reason(problem) });
    const wrong = problem instanceof SignInRefused || problem instanceof errors.JOSEError;
    return answer({ error: "invalid_request" }, wrong || problem instanceof TypeError ? 400 : 503);
  }
}
