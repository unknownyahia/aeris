import { BatteryScreen } from "@/screens/BatteryScreen";
import { PartScreen } from "@/screens/PartScreen";
import { here, need, partAt } from "@/server/here";

type At = { params: Promise<{ id: string }> };
/** Who has five batteries open sees on each tab which one it is. */
export const generateMetadata = async ({ params }: At) => ({ title: (await partAt((await params).id)).code });
/** Flights have their own place on the page. There can be hundreds of them. */
const kind = ["CAPACITY_TEST", "RESISTANCE_TEST", "INSPECTION", "MAKER_DATA"] as const;

export default async function Page({ params }: At) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const path = { partId: id };
  const part = await partAt(id);
  if (part.type.category !== "BATTERY") {
    const [history, integrity] = await Promise.all([
      need(api.GET("/parts/{partId}/history", { params: { path, query: { limit: 10 } } })),
      need(api.GET("/parts/{partId}/integrity", { params: { path } })),
    ]);
    return <PartScreen {...{ who, now, part, integrity }} history={history.items} />;
  }
  const [type, tests, results, integrity] = await Promise.all([
    need(api.GET("/part-types/{typeId}", { params: { path: { typeId: part.type.id } } })),
    need(api.GET("/parts/{partId}/evidence", { params: { path, query: { limit: 100, kind: [...kind] } } })),
    need(api.GET("/parts/{partId}/assessments", { params: { path, query: { limit: 200 } } })),
    need(api.GET("/parts/{partId}/integrity", { params: { path } })),
  ]);
  return (
    <BatteryScreen
      {...{ who, may, now, part, integrity }}
      model={type.battery ?? null}
      tests={tests.items}
      results={results.items}
    />
  );
}
