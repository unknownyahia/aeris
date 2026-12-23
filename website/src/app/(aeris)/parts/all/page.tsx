import { AllPartsScreen, categories, places, type PartsFilter } from "@/screens/AllPartsScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.allParts.name);

type Asked = Record<"category" | "where" | "search" | "after", string | undefined>;

/** The address holds the filters, so a list can be sent to a colleague. What it does not know there, it leaves out. */
export default async function Page({ searchParams }: { searchParams: Promise<Asked> }) {
  const { category, where, search, after } = await searchParams;
  const { api, who, now } = await here();
  const filter: PartsFilter = {
    category: categories.find((c) => c === category),
    where: places.find((p) => p === where),
    search: search?.trim().slice(0, 100) || undefined,
  };
  const asked = Object.fromEntries(Object.entries({ ...filter, cursor: after }).filter(([, v]) => v));
  const list = await need(api.GET("/parts", { params: { query: { limit: 50, ...asked } } }));
  return <AllPartsScreen {...{ who, now, list, filter }} later={!!after} />;
}
