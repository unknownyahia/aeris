import { notFound } from "next/navigation";
import { ResultScreen } from "@/screens/ResultScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.sure.how);

export default async function Page({ params }: { params: Promise<{ id: string; result: string }> }) {
  const { id, result: assessmentId } = await params;
  const { api, who, now } = await here();
  const [part, result] = await Promise.all([
    need(api.GET("/parts/{partId}", { params: { path: { partId: id } } })),
    need(api.GET("/assessments/{assessmentId}", { params: { path: { assessmentId } } })),
  ]);
  if (result.partId !== part.id || !result.evidenceIds[0]) notFound();
  const [test, type, results, protocols, sources] = await Promise.all([
    need(api.GET("/evidence/{evidenceId}", { params: { path: { evidenceId: result.evidenceIds[0] } } })),
    need(api.GET("/part-types/{typeId}", { params: { path: { typeId: part.type.id } } })),
    need(api.GET("/parts/{partId}/assessments", { params: { path: { partId: id }, query: { limit: 50 } } })),
    need(api.GET("/test-protocols")),
    need(api.GET("/sources")),
  ]);
  const { protocol } = test;
  return (
    <ResultScreen
      {...{ who, now, part, result, test }}
      model={type.battery ?? null}
      protocol={
        protocols.items.find((p) => p.code === protocol?.code && p.version === protocol?.version) ?? null
      }
      device={sources.items.find((s) => s.id === test.source.id) ?? null}
      results={results.items}
    />
  );
}
