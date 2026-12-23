import type { Metadata } from "next";
import { WaitingScreen } from "@/screens/WaitingScreen";
import { here } from "@/server/here";
import { text } from "@/text";

export const metadata: Metadata = { title: text.waiting.title };

/** Only the browser knows what waits in it. */
export default async function Page() {
  await here();
  return <WaitingScreen />;
}
