import type { Protocol } from "@/api/types";
import { LoadScreen } from "@/screens/LoadScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { startImport } from "./actions";

export const generateMetadata = titled(() => text.load.title);

/** Qatar first, because AERIS starts there, and then the clock that needs no country. */
const zones = [...new Set(["Asia/Qatar", "UTC", ...Intl.supportedValuesOf("timeZone").sort(byCity)])];
function byCity(a: string, b: string) {
  const city = (zone: string) => zone.slice(zone.indexOf("/") + 1);
  return city(a).localeCompare(city(b));
}
const order: Protocol["status"][] = ["ACTIVE", "DRAFT"];

export default async function Page({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  const { after } = await searchParams;
  const { api, who, may, now } = await here();
  const [sources, protocols, files] = await Promise.all([
    need(api.GET("/sources")),
    need(api.GET("/test-protocols")),
    need(api.GET("/imports", { params: { query: { limit: 20, cursor: after } } })),
  ]);
  const today = now.slice(0, 10);
  const ended = (until: string | null) => Number((until ?? "") < today);
  return (
    <LoadScreen
      {...{ who, now, may, zones, files }}
      devices={sources.items
        .filter((s) => s.active && s.kind === "BENCH_TESTER")
        .sort((a, b) => ended(a.calibratedUntil) - ended(b.calibratedUntil))}
      protocols={protocols.items
        .filter((p) => order.includes(p.status))
        .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))}
      start={startImport.bind(null, who.organisationId)}
    />
  );
}
