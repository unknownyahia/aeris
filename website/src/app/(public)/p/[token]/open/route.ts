import { go } from "@/server/answers";
import { openOrganisation } from "@/server/here";
import { isLabel } from "@/server/labels";

/** Somebody works for two organisations and scanned a label of the other one. A form, because this page runs no program. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await openOrganisation(String((await request.formData()).get("organisation")));
  return go(isLabel(token) ? `/p/${token}` : "/");
}
