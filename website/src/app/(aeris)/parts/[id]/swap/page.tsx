import { notFound, redirect } from "next/navigation";
import { SwapDroneScreen } from "@/screens/SwapDroneScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.swap.which.title);

type Asked = { params: Promise<{ id: string }>; searchParams: Promise<{ search?: string }> };
export default async function Page({ params, searchParams }: Asked) {
  const [{ id }, { search }] = await Promise.all([params, searchParams]);
  const { api, may } = await here();
  if (!may.includes("PART_CHANGE")) notFound();
  const words = search?.trim().slice(0, 100);
  const [part, found] = await Promise.all([
    need(api.GET("/parts/{partId}", { params: { path: { partId: id } } })),
    need(api.GET("/drones", { params: { query: { limit: 50, ...(words ? { search: words } : {}) } } })),
  ]);
  // A search finds drones that are out of use, too, and nothing goes into those.
  const drones = found.items.filter((drone) => drone.inUse);
  // Somebody has typed the code of the one that comes out, and there is only one.
  if (words && drones.length === 1) redirect(`/drones/${drones[0].id}/swap?in=${part.id}`);
  return <SwapDroneScreen {...{ part, drones, may }} search={words} />;
}
