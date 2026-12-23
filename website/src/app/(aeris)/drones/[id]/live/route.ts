import { follow } from "@/server/live";

/** What happens to a drone, as it happens. `src/twin/live.ts` listens. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return follow(request, (await params).id);
}
