"use server";
import type { Result } from "@/api/result";
import type { NewPart, NumberCheck, PartSummary } from "@/api/types";
import type { AddedPart } from "@/screens/AddPartScreen";
import { act } from "@/server/here";
import { tongue } from "@/server/tongue";
import { textIn } from "@/text";

// The first word is always the organisation of the page that shows the form. The backend decides everything.
/** The photos become the first entry in the history of the battery. They never hold up the battery itself. */
export async function addPart(
  organisation: string,
  key: string,
  part: NewPart,
  photos: string[],
): Promise<Result<AddedPart>> {
  const added = await act(organisation, (api) =>
    api.POST("/parts", { params: { header: { "Idempotency-Key": key } }, body: part }),
  );
  if (!added.ok) return added;
  if (!photos.length) return { ok: true, value: { part: added.value } };
  const note = textIn(await tongue()).addPart.photoNote;
  const kept = await act(organisation, (api) =>
    api.POST("/parts/{partId}/evidence", {
      params: { path: { partId: added.value.id }, header: { "Idempotency-Key": `${key}-photos` } },
      body: {
        kind: "INSPECTION",
        place: "ON_SHELF",
        observedAt: added.value.createdAt,
        values: [],
        note,
        fileIds: photos,
      },
    }),
  );
  return { ok: true, value: { part: added.value, photosLost: !kept.ok } };
}
/** Asked while somebody types, so nobody registers the same battery twice. */
export async function checkNumber(
  organisation: string,
  typeId: string,
  value: string,
): Promise<Result<NumberCheck>> {
  return act(organisation, (api) =>
    api.GET("/part-types/{typeId}/numbers", { params: { path: { typeId }, query: { value } } }),
  );
}
export async function findParts(organisation: string, search: string): Promise<Result<PartSummary[]>> {
  const found = await act(organisation, (api) =>
    api.GET("/parts", { params: { query: { category: "BATTERY", search, limit: 8 } } }),
  );
  return found.ok ? { ok: true, value: found.value.items } : found;
}
