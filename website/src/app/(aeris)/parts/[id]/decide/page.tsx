import { notFound } from "next/navigation";
import { DecideScreen } from "@/screens/DecideScreen";
import { mayDecide } from "@/screens/decision-facts";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { decide } from "../../../decisions/actions";

export const generateMetadata = titled(() => text.actions.decide);
const kind = ["CAPACITY_TEST", "RESISTANCE_TEST", "INSPECTION"] as const;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const path = { partId: id };
  const part = await need(api.GET("/parts/{partId}", { params: { path } }));
  if (!mayDecide(part, who.organisationId, may)) notFound();
  if (part.type.category !== "BATTERY") notFound();
  const [type, tests, results, alike] = await Promise.all([
    need(api.GET("/part-types/{typeId}", { params: { path: { typeId: part.type.id } } })),
    need(api.GET("/parts/{partId}/evidence", { params: { path, query: { limit: 100, kind: [...kind] } } })),
    need(api.GET("/parts/{partId}/assessments", { params: { path, query: { limit: 200 } } })),
    need(api.GET("/parts/{partId}/precedents", { params: { path } })),
  ]);
  return (
    <DecideScreen
      {...{ who, now, part }}
      model={type.battery ?? null}
      tests={tests.items}
      results={results.items}
      alike={alike.items}
      save={decide.bind(null, who.organisationId, part.id)}
    />
  );
}
