import { cookies } from "next/headers";
import { cookie } from "@/server/cookies";
import { saveDecisions } from "@/server/files";

/** Decisions and outcomes of a year, for Excel. */
export async function GET(request: Request) {
  return saveDecisions(request, (await cookies()).get(cookie.organisation)?.value);
}
