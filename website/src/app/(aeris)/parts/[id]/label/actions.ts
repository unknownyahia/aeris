"use server";
import type { Result } from "@/api/result";
import type { Label } from "@/api/types";
import { act } from "@/server/here";

export async function replaceLabel(
  organisation: string,
  partId: string,
  key: string,
  reason: string,
): Promise<Result<Label>> {
  return act(organisation, (api) =>
    api.POST("/parts/{partId}/labels", {
      params: { path: { partId }, header: { "Idempotency-Key": key } },
      body: { reason },
    }),
  );
}
