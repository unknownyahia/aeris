import { bringFile } from "@/server/files";
import { sampleArrives } from "@/server/sample-files";

/** Takes in a photo or a report. `src/ui/files.tsx` sends it as soon as somebody has chosen it. */
export async function POST(request: Request) {
  return (await sampleArrives(request)) ?? bringFile(request);
}
