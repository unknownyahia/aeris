import type { Drone, DroneModel, Fleet, NewDrone, Permission } from "@/api/types";
import { text } from "@/text";
import { ButtonLink, Columns, Empty, Frame, Head, Panel, TopBar, type Save, type Who } from "@/ui";
import { AddDroneForm } from "./AddDroneForm";
import type { Then } from "./DroneModelScreen";

export type AddDroneData = {
  who: Who;
  may: Permission[];
  /** GET /drone-models */
  models: DroneModel[];
  /** The fleets into which this person may put a drone. */
  fleets: Fleet[];
  /** This person works with some fleets only, so a new drone has to go into one of them. */
  limited: boolean;
  /** What the address says already. */
  start?: { model?: string; fleet?: string };
  /** POST /drones */
  save: Save<[drone: NewDrone], Drone>;
};
const t = text.addDrone;

/** A drone comes into AERIS. What goes into it comes afterwards. */
export function AddDroneScreen({ who, may, models, fleets, limited, start, save }: AddDroneData) {
  return (
    <Frame active="fleet" who={who}>
      <TopBar path={[{ label: text.places.fleet, href: "/fleet" }, { label: text.actions.addDrone }]} />
      <Head title={t.title} lead={models.length ? t.lead : undefined}>
        {models.length > 0 && (
          <ButtonLink icon="upload" href="/drones/load">
            {t.many}
          </ButtonLink>
        )}
      </Head>
      {models.length ? (
        <AddDroneForm {...{ models, fleets, limited, start, save }} addsModels={may.includes("SETUP")} />
      ) : (
        <NoDroneModel may={may} then="drone" />
      )}
    </Frame>
  );
}

/** Without a model, nobody knows which places a drone has. */
export function NoDroneModel({ may, then }: { may: Permission[]; then: Then }) {
  const adds = may.includes("SETUP");
  return (
    <Columns main={0}>
      <Panel>
        <Empty
          level={2}
          title={t.noModel}
          actions={
            adds && (
              <ButtonLink kind="main" icon="plus" href={`/drones/models/new?then=${then}`}>
                {text.droneModels.add}
              </ButtonLink>
            )
          }
        >
          {adds ? t.noModelWhat : t.noModelAsk}
        </Empty>
      </Panel>
    </Columns>
  );
}
