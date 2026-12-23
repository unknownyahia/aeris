import { fly } from "@/server/live";

/** Orders for a simulated drone. `src/twin/radio.ts` sends them, one after the other. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return fly(request, (await params).id);
}
