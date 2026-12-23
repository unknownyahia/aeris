import { sampleAnswers } from "@/server/sample-files";
import { send } from "@/server/send";

/** Takes what a phone has kept: a test or a swap. `src/ui/outbox.ts` sends it, at once or when the signal is back. */
export async function POST(request: Request) {
  return (await sampleAnswers(request)) ?? send(request);
}
