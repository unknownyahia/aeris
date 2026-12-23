import { cookies } from "next/headers";
import { cookie } from "@/server/cookies";
import { openFile } from "@/server/files";
import { sampleOpens } from "@/server/sample-files";

/** Shows a photo or saves a report. With `?size=small` the small version of a photo, for lists. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return sampleOpens(request, id) ?? openFile(request, id, (await cookies()).get(cookie.organisation)?.value);
}
