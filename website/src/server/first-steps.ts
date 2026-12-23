import type { WorkQueue } from "@/api/types";
import type { FirstStepsDone } from "@/screens/FirstSteps";
import { need, type Here } from "./here";

/**
 * What a new customer has not done yet. Nothing for everybody who has a first result, and for somebody who may not set
 * things up. The work queue itself shows a result in most cases, so a busy organisation pays with no extra question.
 * A test says nothing here, and neither does the date of the next one: without a signed protocol a test is only kept.
 */
export async function firstSteps(
  { api, me, may }: Pick<Here, "api" | "me" | "may">,
  work: WorkQueue,
): Promise<FirstStepsDone | undefined> {
  const knows = work.items.some((item) => item.health?.retentionPercent != null);
  if (!may.includes("SETUP") || knows) return undefined;
  const some = { category: "BATTERY", limit: 1 };
  const batteries = await need(api.GET("/parts", { params: { query: some } }));
  if (batteries.counts.all > batteries.counts.none) return undefined;
  const [drones, inside, devices, protocols] = await Promise.all([
    need(api.GET("/drones", { params: { query: { limit: 1 } } })),
    need(api.GET("/parts", { params: { query: { ...some, where: "INSTALLED" } } })),
    need(api.GET("/sources")),
    need(api.GET("/test-protocols")),
  ]);
  // A workshop has the batteries of others in its hands, and no drones.
  const flies = me.organisation.kind === "OPERATOR" || drones.counts.all > 0;
  return {
    ...(flies ? { drones: drones.counts.all > 0 } : {}),
    batteries: batteries.counts.all > 0,
    ...(flies ? { inside: inside.counts.all > 0 } : {}),
    tester: devices.items.some((device) => device.kind === "BENCH_TESTER" && device.active),
    protocol: protocols.items.some((protocol) => protocol.status === "ACTIVE"),
    test: false,
  };
}
