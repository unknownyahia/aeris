import { openPublicDocument } from "@/server/files";

type Address = { params: Promise<{ token: string; file: string }> };

/** The declaration of conformity and the other documents that everybody may read who scans the label. */
export async function GET(request: Request, { params }: Address) {
  const { token, file } = await params;
  return openPublicDocument(request, token, file);
}
