import type { Result } from "@/api/result";
import type { DroneSummary, PartSummary } from "@/api/types";
import { result } from "@/api/client";
import { answer } from "./answers";
import { act, type Here } from "./here";
import { refused } from "./refused";
import { isId, statusOf } from "./send";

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

/** What the search of every page finds, a few of each kind. */
export type Found = { parts: PartSummary[]; drones: DroneSummary[] };
const few = 6;

/** Asked while somebody types. The organisation is that of the page: somebody may have two windows. */
export async function find(request: Request): Promise<Response> {
  const asked = new URL(request.url).searchParams;
  const search = asked.get("words")?.trim().slice(0, 100);
  const organisation = asked.get("organisation");
  if (!search || !isId(organisation)) return refused(request, { status: 404, code: "NOT_FOUND" });
  const query = { search, limit: few };
  const [parts, drones] = await Promise.all([
    act(organisation, (api) => api.GET("/parts", { params: { query } })),
    act(organisation, (api) => api.GET("/drones", { params: { query } })),
  ]);
  if (!parts.ok) return answer(parts, statusOf(parts));
  if (!drones.ok) return answer(drones, statusOf(drones));
  return answer({ parts: parts.value.items, drones: drones.value.items } satisfies Found);
}
