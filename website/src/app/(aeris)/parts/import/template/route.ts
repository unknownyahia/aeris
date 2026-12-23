import { cookies } from "next/headers";
import { cookie } from "@/server/cookies";
import { saveTemplate } from "@/server/files";

/** An empty table for test results, for Excel. */
export async function GET(request: Request) {
  return saveTemplate(request, (await cookies()).get(cookie.organisation)?.value);
}
