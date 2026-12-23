import { BatteryScreen } from "@/screens/BatteryScreen";
import { PartScreen } from "@/screens/PartScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.places.parts);
/** Flights have their own place on the page. There can be hundreds of them. */
const kind = ["CAPACITY_TEST", "RESISTANCE_TEST", "INSPECTION", "MAKER_DATA"] as const;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const path = { partId: id };
  const part = await need(api.GET("/parts/{partId}", { params: { path } }));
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
