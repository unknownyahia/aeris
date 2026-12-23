import { notFound, redirect } from "next/navigation";
import type { PartSummary } from "@/api/types";
import { SwapPartScreen } from "@/screens/SwapPartScreen";
import { SwapScreen } from "@/screens/SwapScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { percentOf } from "@/ui/health";

export const generateMetadata = titled(() => text.actions.swap);

type Asked = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ slot?: string; in?: string; search?: string }>;
};
const nothing = "nothing";

/** Which place, what goes in, and yes: whatever the address says already is not asked again. */
export default async function Page({ params, searchParams }: Asked) {
  const [{ id }, { slot: code, in: wish, search }] = await Promise.all([params, searchParams]);
  const { api, may, now, who } = await here();
  if (!may.includes("PART_CHANGE")) notFound();
  const getPart = (partId: string) => need(api.GET("/parts/{partId}", { params: { path: { partId } } }));
  const [drone, next] = await Promise.all([
    need(api.GET("/drones/{droneId}", { params: { path: { droneId: id } } })),
    wish && wish !== nothing ? getPart(wish) : null,
  ]);
  // Nothing goes into it any more, and its page says so.
  if (!drone.inUse) redirect(`/drones/${drone.id}`);
  const fitting = drone.slots.filter((s) => !next || s.category === next.type.category);
  const slot = code ? drone.slots.find((s) => s.code === code) : fitting.length === 1 ? fitting[0] : null;
  if (slot === undefined || (wish === nothing && !slot?.part)) notFound();
  if (!slot || !wish) {
    const words = search?.trim().slice(0, 100);
    const query = { category: slot?.category, where: "IN_STOCK" as const, limit: 200 };
    const shelf = slot
      ? await need(
          api.GET("/parts", { params: { query: { ...query, ...(words ? { search: words } : {}) } } }),
        )
      : { items: [] };
    const model = slot?.part?.typeName;
    const worth = (part: PartSummary) => [part.typeName === model ? 1 : 0, percentOf(part.health) ?? -1];
    const best = shelf.items
      .map((part) => ({ part, worth: worth(part) }))
      .sort((a, b) => b.worth[0] - a.worth[0] || b.worth[1] - a.worth[1])
      .slice(0, 30)
      .map(({ part }) => part);
    return (
      <SwapPartScreen
        {...{ may, drone, slot }}
        category={next?.type.category}
        shelf={best}
        search={words}
        partId={next?.id}
      />
    );
  }
  const out = slot.part ? await getPart(slot.part.id) : null;
  const models = [...new Set([out, next].flatMap((part) => (part ? [part.type.id] : [])))];
  const volts = await Promise.all(
    models.map(async (typeId) => {
      const type = await need(api.GET("/part-types/{typeId}", { params: { path: { typeId } } }));
      return [typeId, type.battery?.nominalVoltageV] as const;
    }),
  );
  return (
    <SwapScreen
      key={`${slot.code} ${next?.id}`}
      {...{ now, drone, slot, out, next }}
      organisationId={who.organisationId}
      volts={Object.fromEntries(volts)}
    />
  );
}
