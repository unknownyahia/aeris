"use server";
import { version } from "@/api/client";
import type { Result } from "@/api/result";
import type {
  AccessGrant,
  ElectronicsChange,
  EvidenceInput,
  Identifier,
  NewElectronics,
  NewGrant,
  NewNumber,
  NumberChange,
  Part,
  PartChange,
  Transfer,
} from "@/api/types";
import type { SavedTest } from "@/screens/AddTestScreen";
import type { TakenBack } from "@/screens/CorrectTestScreen";
import { act } from "@/server/here";

// The first word is always the organisation of the page that shows the form. The backend decides everything.
export async function correctTest(
  organisation: string,
  evidenceId: string,
  key: string,
  reason: string,
  evidence: EvidenceInput,
): Promise<Result<SavedTest>> {
  return act(organisation, (api) =>
    api.POST("/evidence/{evidenceId}/corrections", {
      params: { path: { evidenceId }, header: { "Idempotency-Key": key } },
      body: { reason, evidence },
    }),
  );
}
export async function takeTestBack(
  organisation: string,
  evidenceId: string,
  key: string,
  reason: string,
  belongsTo: string,
): Promise<Result<TakenBack>> {
  return act(organisation, (api) =>
    api.POST("/evidence/{evidenceId}/withdrawal", {
      params: { path: { evidenceId }, header: { "Idempotency-Key": key } },
      body: { reason, ...(belongsTo ? { belongsTo } : {}) },
    }),
  );
}
export async function addNumber(
  organisation: string,
  partId: string,
  key: string,
  number: NewNumber,
): Promise<Result<Identifier>> {
  return act(organisation, (api) =>
    api.POST("/parts/{partId}/identifiers", {
      params: { path: { partId }, header: { "Idempotency-Key": key } },
      body: number,
    }),
  );
}
export async function changeNumber(
  organisation: string,
  partId: string,
  _key: string,
  identifierId: string,
  change: NumberChange,
): Promise<Result<Identifier>> {
  return act(organisation, (api) =>
    api.PATCH("/parts/{partId}/identifiers/{identifierId}", {
      params: { path: { partId, identifierId } },
      body: change,
    }),
  );
}
export async function replaceElectronics(
  organisation: string,
  partId: string,
  key: string,
  change: NewElectronics,
): Promise<Result<ElectronicsChange>> {
  return act(organisation, (api) =>
    api.POST("/parts/{partId}/electronics-changes", {
      params: { path: { partId }, header: { "Idempotency-Key": key } },
      body: change,
    }),
  );
}
/** `seen` is the version that the page showed, so nobody overwrites what somebody else saved in the meantime. */
export async function changePart(
  organisation: string,
  partId: string,
  seen: number,
  _key: string,
  change: PartChange,
): Promise<Result<Part>> {
  return act(organisation, (api) =>
    api.PATCH("/parts/{partId}", {
      params: { path: { partId }, header: { "If-Match": version(seen) } },
      body: change,
    }),
  );
}
export async function givePart(
  organisation: string,
  key: string,
  grant: NewGrant,
): Promise<Result<AccessGrant>> {
  return act(organisation, (api) =>
    api.POST("/access-grants", { params: { header: { "Idempotency-Key": key } }, body: grant }),
  );
}
export async function movePart(
  organisation: string,
  partId: string,
  seen: number,
  key: string,
  transfer: Transfer,
): Promise<Result<undefined>> {
  return act(organisation, (api) =>
    api.POST("/parts/{partId}/transfer", {
      params: { path: { partId }, header: { "Idempotency-Key": key, "If-Match": version(seen) } },
      body: transfer,
    }),
  );
}
