import type { Drone, DroneNames, DroneUse, Fleet, Permission } from "@/api/types";
import { text } from "@/text";
import { Columns, Frame, Head, Panel, TopBar, type Save, type Who } from "@/ui";
import { DroneFleet, DroneInUse, DroneNamesForm } from "./ChangeDroneForms";

export type ChangeDroneData = {
  who: Who;
  may: Permission[];
  drone: Drone;
  /** GET /fleets */
  fleets: Fleet[];
  /** PATCH /drones/{droneId} */
  rename: Save<[names: DroneNames], Drone>;
  /** PUT /drones/{droneId}/fleet */
  move: Save<[fleetId: string | null], Drone>;
  /** PUT /drones/{droneId}/use */
  use: Save<[use: DroneUse], Drone>;
};
const t = text.changeDrone;

/** What a drone is: its names, its fleet, and whether it still flies. Each has its own form and its own line in the history. */
export function ChangeDroneScreen({ who, may, drone, fleets, rename, move, use }: ChangeDroneData) {
  const sorts = may.includes("FLEETS");
  return (
    <Frame active="fleet" who={who}>
      <TopBar
        path={[
          { label: text.places.fleet, href: "/fleet" },
          { label: drone.code, href: `/drones/${drone.id}` },
          { label: text.actions.change },
        ]}
      />
      <Head title={t.title(drone.code)} lead={t.lead} />
      <Columns main={sorts ? 1.5 : 0}>
        <div className="a-stack">
          {may.includes("ASSET_ADD") && (
            <Panel title={t.names}>
              <p className="a-note s-under-title">{t.namesWhat}</p>
              <DroneNamesForm key={`${drone.code} ${drone.serialNumber}`} {...{ drone, rename }} />
            </Panel>
          )}
          {sorts && (
            <Panel title={t.fleet}>
              <DroneFleet key={drone.fleet?.id ?? ""} {...{ drone, fleets, move }} />
            </Panel>
          )}
        </div>
        {sorts && (
          <aside>
            <Panel title={drone.inUse ? t.use : t.back}>
              <DroneInUse
                key={String(drone.inUse)}
                {...{ drone, use }}
                mayTakeOut={may.includes("PART_CHANGE")}
              />
            </Panel>
          </aside>
        )}
      </Columns>
    </Frame>
  );
}
