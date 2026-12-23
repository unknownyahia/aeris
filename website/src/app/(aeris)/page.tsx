import type { Metadata } from "next";
import { WorkQueueScreen } from "@/screens/WorkQueueScreen";
import { firstSteps } from "@/server/first-steps";
import { here, need } from "@/server/here";
import { text } from "@/text";

export const metadata: Metadata = { title: text.places.work };

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const { api, me, who, may, now } = await here();
  const work = await need(
    api.GET("/work-items", { params: { query: { limit: 50, ...(from ? { cursor: from } : {}) } } }),
  );
  const first = from ? undefined : await firstSteps({ api, me, may }, work);
  return <WorkQueueScreen {...{ who, now, work, first }} invites={may.includes("PEOPLE")} later={!!from} />;
}
