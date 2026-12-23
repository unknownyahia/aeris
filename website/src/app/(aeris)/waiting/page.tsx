import { WaitingScreen } from "@/screens/WaitingScreen";
import { here } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.waiting.title);

/** Only the browser knows what waits in it. */
export default async function Page() {
  await here();
  return <WaitingScreen />;
}
