"use server";
import type { Result } from "@/api/result";
import type {
  Drone,
  DroneModel,
  DroneNames,
  DroneUse,
  NewDrone,
  NewDroneModel,
  NewDrones,
  NewMaintenance,
} from "@/api/types";
import { act, patient } from "@/server/here";

// The first word is always the organisation of the page that shows the form. The backend decides everything. `version`
// is the one that the page showed, so nobody overwrites what somebody else saved in the meantime.
export async function addDrone(organisation: string, key: string, drone: NewDrone): Promise<Result<Drone>> {
  return act(organisation, (api) =>
    api.POST("/drones", { params: { header: { "Idempotency-Key": key } }, body: drone }),
  );
}
export async function addDrones(
  organisation: string,
  key: string,
  drones: NewDrones,
): Promise<Result<{ added: number }>> {
  return act(
    organisation,
    (api) => api.POST("/drones/many", { params: { header: { "Idempotency-Key": key } }, body: drones }),
    patient,
  );
}
const seen = (droneId: string, version: number) => ({
  path: { droneId },
  header: { "If-Match": `"${version}"` },
});
export async function renameDrone(
  organisation: string,
  droneId: string,
  version: number,
  _key: string,
  names: DroneNames,
): Promise<Result<Drone>> {
  return act(organisation, (api) =>
    api.PATCH("/drones/{droneId}", { params: seen(droneId, version), body: names }),
  );
}
export async function moveDrone(
  organisation: string,
  droneId: string,
  version: number,
  _key: string,
  fleetId: string | null,
): Promise<Result<Drone>> {
  return act(organisation, (api) =>
    api.PUT("/drones/{droneId}/fleet", { params: seen(droneId, version), body: { fleetId } }),
  );
}
export async function setDroneUse(
  organisation: string,
  droneId: string,
  version: number,
  _key: string,
  use: DroneUse,
): Promise<Result<Drone>> {
  return act(organisation, (api) =>
    api.PUT("/drones/{droneId}/use", { params: seen(droneId, version), body: use }),
  );
}
export async function recordMaintenance(
  organisation: string,
  droneId: string,
  key: string,
  work: NewMaintenance,
): Promise<Result<unknown>> {
  return act<unknown>(organisation, (api) =>
    api.POST("/drones/{droneId}/maintenance", {
      params: { path: { droneId }, header: { "Idempotency-Key": key } },
      body: work,
    }),
  );
}
export async function addDroneModel(
  organisation: string,
  key: string,
  model: NewDroneModel,
): Promise<Result<DroneModel>> {
  return act(organisation, (api) =>
    api.POST("/drone-models", { params: { header: { "Idempotency-Key": key } }, body: model }),
  );
}
export async function changeDroneModel(
  organisation: string,
  modelId: string,
  version: number,
  _key: string,
  model: NewDroneModel,
): Promise<Result<DroneModel>> {
  return act(organisation, (api) =>
    api.PUT("/drone-models/{modelId}", {
      params: { path: { modelId }, header: { "If-Match": `"${version}"` } },
      body: model,
    }),
  );
}
