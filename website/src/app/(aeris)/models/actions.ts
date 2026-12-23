"use server";
import type { Result } from "@/api/result";
import type { ModelDocument, NewPartType, PartType } from "@/api/types";
import { act } from "@/server/here";

// The first word is always the organisation of the page that shows the form. The backend decides everything.
export async function addModel(
  organisation: string,
  key: string,
  model: NewPartType,
): Promise<Result<PartType>> {
  return act(organisation, (api) =>
    api.POST("/part-types", { params: { header: { "Idempotency-Key": key } }, body: model }),
  );
}
/** `version` is the one that the page showed, so nobody overwrites what somebody else saved in the meantime. */
export async function changeModel(
  organisation: string,
  typeId: string,
  version: number,
  _key: string,
  model: NewPartType,
): Promise<Result<PartType>> {
  return act(organisation, (api) =>
    api.PUT("/part-types/{typeId}", {
      params: { path: { typeId }, header: { "If-Match": `"${version}"` } },
      body: model,
    }),
  );
}
/** The first problem stops it, and what was added until then stays. The same again adds nothing twice. */
export async function addDocument(
  organisation: string,
  typeId: string,
  key: string,
  files: string[],
  kind: ModelDocument["kind"],
): Promise<Result<undefined>> {
  for (const fileId of files) {
    const added = await act(organisation, (api) =>
      api.POST("/part-types/{typeId}/documents", {
        params: { path: { typeId }, header: { "Idempotency-Key": `${key}-${fileId.slice(-12)}` } },
        body: { fileId, kind },
      }),
    );
    if (!added.ok) return added;
  }
  return { ok: true, value: undefined };
}
export async function removeDocument(
  organisation: string,
  typeId: string,
  _key: string,
  fileId: string,
): Promise<Result<undefined>> {
  return act(organisation, (api) =>
    api.DELETE("/part-types/{typeId}/documents/{fileId}", { params: { path: { typeId, fileId } } }),
  );
}
