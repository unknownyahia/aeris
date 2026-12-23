import type { DroneModel, Fleet, NewDrones, Permission } from "@/api/types";
import { text } from "@/text";
import { Frame, Head, TopBar, type Save, type Who } from "@/ui";
import { NoDroneModel } from "./AddDroneScreen";
import { ManyDronesForm } from "./ManyDronesForm";

export type ManyDronesData = {
  who: Who;
  may: Permission[];
  models: DroneModel[];
  fleets: Fleet[];
  limited: boolean;
  start?: { model?: string; fleet?: string };
  /** POST /drones/many */
  save: Save<[drones: NewDrones], { added: number }>;
};
const t = text.manyDrones;

/** A whole delivery, copied from a table. Nothing is saved before every line is right. */
export function ManyDronesScreen({ who, may, models, fleets, limited, start, save }: ManyDronesData) {
  return (
    <Frame active="fleet" who={who}>
      <TopBar path={[{ label: text.places.fleet, href: "/fleet" }, { label: t.title }]} />
      <Head title={t.title} lead={models.length ? t.lead : undefined} />
      {models.length ? (
        <ManyDronesForm {...{ models, fleets, limited, start, save }} addsModels={may.includes("SETUP")} />
      ) : (
        <NoDroneModel may={may} then="drones" />
      )}
    </Frame>
  );
}
