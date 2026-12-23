import { cookies } from "next/headers";
import { cookie } from "@/server/cookies";
import { saveTests } from "@/server/files";

/** All tests of a year, for Excel. */
export async function GET(request: Request) {
  return saveTests(request, (await cookies()).get(cookie.organisation)?.value);
}
