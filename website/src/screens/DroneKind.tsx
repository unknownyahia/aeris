"use client";
import { useState } from "react";
import type { DroneModel, Fleet } from "@/api/types";
import { text } from "@/text";
import { SelectField } from "@/ui";
import { Link } from "@/ui/link";
import type { AddDroneData } from "./AddDroneScreen";
import { nameOf } from "./drone-facts";
import type { Then } from "./DroneModelScreen";

const t = text.addDrone;
const none = "none";

/** The model and the fleet, for one new drone and for many. Most new drones are of the kind that somebody has most of. */
export function useKind({ models, fleets, start }: Pick<AddDroneData, "models" | "fleets" | "start">) {
  const [modelId, setModel] = useState(
    () =>
      models.find((m) => m.id === start?.model)?.id ?? [...models].sort((a, b) => b.drones - a.drones)[0].id,
  );
  const [fleet, setFleet] = useState(
    () => fleets.find((f) => f.id === start?.fleet)?.id ?? (fleets.length === 1 ? fleets[0].id : ""),
  );
  return {
    model: models.find((m) => m.id === modelId) ?? models[0],
    setModel,
    fleet,
    setFleet,
    fleetMissing: fleets.length > 0 && !fleet,
    /** What the backend gets. */
    kind: { modelId, ...(fleet && fleet !== none ? { fleetId: fleet } : {}) },
  };
}
/** Which model, and into which fleet. */
export function DroneKind({
  kind: { model, setModel, fleet, setFleet },
  models,
  fleets,
  limited,
  addsModels,
  error,
  changed,
  then,
}: {
  kind: ReturnType<typeof useKind>;
  models: DroneModel[];
  fleets: Fleet[];
  limited: boolean;
  addsModels: boolean;
  /** What is wrong with the fleet. */
  error?: string;
  changed: () => void;
  /** Where the form for a new model leads back to. */
  then: Then;
}) {
  return (
    <>
      <div>
        <SelectField
          id="model"
          label={t.model}
          value={model.id}
          onChange={(e) => {
            setModel(e.target.value);
            changed();
          }}
          options={models.map((m) => ({ value: m.id, label: nameOf(m) }))}
        />
        {addsModels && (
          <p className="a-note s-under">
            <Link href={`/drones/models/new?then=${then}`}>{t.another}</Link>
          </p>
        )}
      </div>
      {fleets.length > 0 && (
        <SelectField
          id="fleetId"
          label={t.fleet}
          hint={t.fleetHint}
          value={fleet}
          onChange={(e) => {
            setFleet(e.target.value);
            changed();
          }}
          error={error}
          options={[
            ...(fleet ? [] : [{ value: "", label: t.choose }]),
            ...fleets.map((f) => ({ value: f.id, label: f.name })),
            ...(limited ? [] : [{ value: none, label: t.noFleet }]),
          ]}
        />
      )}
    </>
  );
}
