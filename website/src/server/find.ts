import type { Result } from "@/api/result";
import type { PartSummary } from "@/api/types";
import { result } from "@/api/client";
import type { Here } from "./here";

/** Parts by what stands on them: the code of the label, the number of the maker or the own code. */
export async function findParts(api: Here["api"], words: string): Promise<Result<PartSummary[]>> {
  const answer = await result(api.GET("/parts", { params: { query: { search: words, limit: 20 } } }));
  if (!answer.ok) return answer;
  const { items } = answer.value;
  // Whoever types a whole number means this one, and not a longer one that begins with it.
  const plain = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();
  const exact = items.filter((part) =>
    [part.code, part.serialNumber ?? ""].some((x) => plain(x) === plain(words)),
  );
  return { ok: true, value: exact.length ? exact : items };
}
