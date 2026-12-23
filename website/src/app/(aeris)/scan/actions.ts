"use server";
import type { Result } from "@/api/result";
import type { PartSummary } from "@/api/types";
import { act } from "@/server/here";

/** Which battery has this label? Nobody, when it was cancelled or belongs to somebody else. */
export async function findLabel(organisation: string, label: string): Promise<Result<PartSummary[]>> {
  const answer = await act(organisation, (api) =>
    api.GET("/parts", { params: { query: { search: label.slice(0, 40), limit: 2 } } }),
  );
  return answer.ok ? { ok: true, value: answer.value.items } : answer;
}
