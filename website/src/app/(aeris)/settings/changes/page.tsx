import { HistoryScreen } from "@/screens/HistoryScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.people.tabs.changes);

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const [{ api, who, now }, { from }] = await Promise.all([here(), searchParams]);
  const history = await need(
    api.GET("/organisation/history", { params: { query: { limit: 50, cursor: from } } }),
  );
  return (
    <HistoryScreen
      {...{ who, now }}
      of={{ kind: "organisation" }}
      entries={history.items}
      next={history.next}
      older={!!from}
    />
  );
}
