import { notFound } from "next/navigation";
import { here, need } from "./here";

/** What both forms for new drones need: one drone, and many. */
export async function forNewDrones(asked: Promise<{ model?: string; fleet?: string }>) {
  const start = await asked;
  const { api, me, who, may } = await here();
  if (!may.includes("ASSET_ADD")) notFound();
  const [models, fleets] = await Promise.all([need(api.GET("/drone-models")), need(api.GET("/fleets"))]);
  const limited = me.fleets.length > 0;
  return {
    ...{ who, may, limited, start },
    models: models.items,
    fleets: fleets.items.filter((f) => !limited || me.fleets.includes(f.id)),
  };
}
