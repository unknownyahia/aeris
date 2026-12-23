import { cookies } from "next/headers";
import { go, origin } from "@/server/answers";
import { cookie, cookieRules } from "@/server/cookies";
import { isLanguage } from "@/text/language";

const year = 365 * 24 * 60 * 60;

/** Somebody chooses the language. The page they were on comes back in it. */
export async function POST(request: Request) {
  const to = (await request.formData()).get("to");
  if (isLanguage(to)) (await cookies()).set(cookie.language, to, { ...cookieRules, maxAge: year });
  const from = URL.parse(request.headers.get("referer") ?? "");
  return go(from?.origin === origin() ? from.href : "/");
}
