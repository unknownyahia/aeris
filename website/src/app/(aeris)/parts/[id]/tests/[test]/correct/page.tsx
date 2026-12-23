import { notFound, redirect } from "next/navigation";
import { CorrectTestScreen } from "@/screens/CorrectTestScreen";
import { mayCorrect } from "@/screens/correction-facts";
import type { ProtocolBody } from "@/screens/test-check";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { correctTest, takeTestBack } from "../../../actions";

export const generateMetadata = titled(() => text.correct.title);

export default async function Page({ params }: { params: Promise<{ id: string; test: string }> }) {
  const { id, test: testId } = await params;
  const { api, who, may, now } = await here();
  const [part, test] = await Promise.all([
    need(api.GET("/parts/{partId}", { params: { path: { partId: id } } })),
    need(api.GET("/evidence/{evidenceId}", { params: { path: { evidenceId: testId } } })),
  ]);
  if (test.partId !== part.id) notFound();
  // Somebody was faster: the newer one stands on the page of the battery.
  if (test.correctedBy || test.withdrawn) redirect(`/parts/${part.id}`);
  if (!mayCorrect(test, who, may, now)) notFound();
  const [type, sources, protocols] = await Promise.all([
    need(api.GET("/part-types/{typeId}", { params: { path: { typeId: part.type.id } } })),
    need(api.GET("/sources")),
    need(api.GET("/test-protocols")),
  ]);
  const others = sources.items.filter(
    (s) => s.id !== test.source.id && s.active && s.kind === test.source.kind,
  );
  const protocol = protocols.items.find(
    (p) => p.code === test.protocol?.code && p.version === test.protocol?.version,
  );
  return (
    <CorrectTestScreen
      {...{ part, test, now }}
      ratedCapacityAh={type.battery?.ratedCapacityAh ?? null}
      devices={[test.source, ...others]}
      protocol={(protocol?.body as ProtocolBody | undefined) ?? null}
      correct={correctTest.bind(null, who.organisationId, test.id)}
      takeBack={takeTestBack.bind(null, who.organisationId, test.id)}
    />
  );
}
