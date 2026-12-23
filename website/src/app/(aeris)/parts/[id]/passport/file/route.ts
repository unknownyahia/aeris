import { cookies } from "next/headers";
import { cookie } from "@/server/cookies";
import { savePassport } from "@/server/files";

/** The official forms of one battery, filled in, for another program. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return savePassport(request, (await params).id, (await cookies()).get(cookie.organisation)?.value);
}
