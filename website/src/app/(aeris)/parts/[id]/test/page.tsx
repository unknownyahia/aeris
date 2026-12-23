import { AddTestScreen } from "@/screens/AddTestScreen";
import { TestNotPossible } from "@/screens/TestNotPossible";
import type { ProtocolBody } from "@/screens/test-check";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.test.title);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const part = await need(api.GET("/parts/{partId}", { params: { path: { partId: id } } }));
  const at = { params: { path: { partId: id }, query: { kind: ["CAPACITY_TEST" as const], limit: 1 } } };
  const [type, sources, protocols, tests] = await Promise.all([
    need(api.GET("/part-types/{typeId}", { params: { path: { typeId: part.type.id } } })),
    need(api.GET("/sources")),
    need(api.GET("/test-protocols")),
    need(api.GET("/parts/{partId}/evidence", at)),
  ]);
  const testers = sources.items.filter((s) => s.active && s.kind === "BENCH_TESTER");
  const today = now.slice(0, 10);
  testers.sort(
    (a, b) => Number((b.calibratedUntil ?? "") >= today) - Number((a.calibratedUntil ?? "") >= today),
  );
  // The newest protocol that counts here, or else the newest draft: then the result waits for the expert.
  const protocol =
    protocols.items.find((p) => p.status === "ACTIVE") ?? protocols.items.find((p) => p.status === "DRAFT");
  const rated = type.battery?.ratedCapacityAh;
  const missing = !may.includes("EVIDENCE_ADD")
    ? "permission"
    : !testers.length
      ? "device"
      : !rated
        ? "capacity"
        : !protocol
          ? "protocol"
          : null;
  if (missing || !rated || !protocol)
    return <TestNotPossible part={part} missing={missing ?? "protocol"} maySetUp={may.includes("SETUP")} />;
  return (
    <AddTestScreen
      {...{ now, who, part }}
      devices={testers}
      ratedCapacityAh={rated}
      protocol={{ code: protocol.code, version: protocol.version, body: protocol.body as ProtocolBody }}
      draft={protocol.status === "DRAFT"}
      last={part.health}
      before={tests.items[0]?.values}
    />
  );
}
