"use server";
import type { Result } from "@/api/result";
import type { Import, NewBatteries, NewImport } from "@/api/types";
import { act, patient } from "@/server/here";

// The first word is always the organisation of the page that shows the form. The backend decides everything.
export async function startImport(
  organisation: string,
  key: string,
  file: NewImport,
): Promise<Result<Import>> {
  return act(
    organisation,
    (api) => api.POST("/imports", { params: { header: { "Idempotency-Key": key } }, body: file }),
    patient,
  );
}
export async function confirmImport(
  organisation: string,
  importId: string,
  key: string,
): Promise<Result<Import>> {
  return act(
    organisation,
    (api) =>
      api.POST("/imports/{importId}/confirmation", {
        params: { path: { importId }, header: { "Idempotency-Key": key } },
      }),
    patient,
  );
}
export async function takeImportBack(
  organisation: string,
  importId: string,
  key: string,
  reason: string,
): Promise<Result<Import>> {
  return act(
    organisation,
    (api) =>
      api.POST("/imports/{importId}/withdrawal", {
        params: { path: { importId }, header: { "Idempotency-Key": key } },
        body: { reason },
      }),
    patient,
  );
}
export async function registerFromImport(
  organisation: string,
  importId: string,
  key: string,
  batteries: NewBatteries,
): Promise<Result<Import>> {
  return act(
    organisation,
    (api) =>
      api.POST("/imports/{importId}/batteries", {
        params: { path: { importId }, header: { "Idempotency-Key": key } },
        body: batteries,
      }),
    patient,
  );
}
