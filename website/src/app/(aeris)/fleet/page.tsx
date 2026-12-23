import { FleetScreen, type FleetFilter } from "@/screens/FleetScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.places.fleet);

type Asked = Record<"fleet" | "health" | "todo" | "search" | "after", string | undefined>;
const healths = ["GOOD", "WORN", "WEAK", "NOT_ENOUGH_DATA"] as const;

/** The address holds the filters, so a list can be sent to a colleague. What it does not know there, it leaves out. */
export default async function Page({ searchParams }: { searchParams: Promise<Asked> }) {
  const { fleet, health, todo, search, after } = await searchParams;
  const { api, who, may, now } = await here();
  const filter: FleetFilter = {
    fleet: fleet && /^[0-9a-f-]{36}$/i.test(fleet) ? fleet : undefined,
    health: healths.find((h) => h === health),
    todo: todo === "yes" ? todo : undefined,
    search: search?.trim().slice(0, 100) || undefined,
  };
  const query = {
    limit: 50,
    ...(filter.fleet ? { fleet: filter.fleet } : {}),
    ...(filter.health ? { health: filter.health } : {}),
    ...(filter.search ? { search: filter.search } : {}),
    ...(filter.todo ? { withWork: true } : {}),
    ...(after ? { cursor: after } : {}),
  };
  const [list, fleets] = await Promise.all([
    need(api.GET("/drones", { params: { query } })),
    need(api.GET("/fleets")),
  ]);
  return <FleetScreen {...{ who, may, now, list, filter }} fleets={fleets.items} later={!!after} />;
}
