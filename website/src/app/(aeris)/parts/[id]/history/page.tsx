import { HistoryScreen } from "@/screens/HistoryScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.history.path);
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> };

export default async function Page({ params, searchParams }: Props) {
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  const { api, who, now } = await here();
  const path = { partId: id };
  const [part, history, integrity] = await Promise.all([
    need(api.GET("/parts/{partId}", { params: { path } })),
    need(api.GET("/parts/{partId}/history", { params: { path, query: { limit: 50, cursor: from } } })),
    need(api.GET("/parts/{partId}/integrity", { params: { path } })),
  ]);
  return (
    <HistoryScreen
      {...{ who, now, integrity }}
      of={{ kind: "part", id: part.id, code: part.code }}
      entries={history.items}
      next={history.next}
      older={!!from}
    />
  );
}
