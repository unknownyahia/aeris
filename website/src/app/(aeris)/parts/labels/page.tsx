import { LabelsScreen } from "@/screens/LabelsScreen";
import { isOnThisComputer } from "@/server/addresses";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.labels.title);

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; after?: string }>;
}) {
  const { search, after } = await searchParams;
  const { api, who, now } = await here();
  // Four sheets of 24 at a time.
  const query = { category: "BATTERY", limit: 96, search: search?.trim() || undefined, cursor: after };
  const labels = await need(api.GET("/labels", { params: { query } }));
  return (
    <LabelsScreen
      {...{ who, now, labels }}
      search={query.search}
      later={!!after}
      onThisComputer={isOnThisComputer()}
    />
  );
}
