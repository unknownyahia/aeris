import { version } from "@/api/client";
import type { Result } from "@/api/result";
import type { EvidenceInput, NewContent } from "@/api/types";
import { answer } from "./answers";
import { act, currentSession, type Here } from "./here";
import { stateOf } from "./sessions";

/** One thing from the outbox of a browser. Nothing in it is believed: the backend checks everything again. */
type Sent = {
  kind: string;
  key: string;
  organisation: string;
  person: string;
  to: Record<string, unknown>;
  content: object;
  fileIds: string[];
};
type Way = (api: Here["api"], sent: Sent) => ReturnType<Parameters<typeof act<unknown>>[1]>;

export const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const isText = (value: unknown, most: number) =>
  typeof value === "string" && value.length > 0 && value.length <= most;
const isThing = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const ways: Record<string, { fits: (to: Record<string, unknown>) => boolean; go: Way }> = {
  test: {
    fits: ({ part }) => isId(part),
    go: (api, { key, to, content, fileIds }) =>
      api.POST("/parts/{partId}/evidence", {
        params: { path: { partId: `${to.part}` }, header: { "Idempotency-Key": key } },
        body: { ...content, ...(fileIds.length ? { fileIds } : {}) } as EvidenceInput,
      }),
  },
  swap: {
    fits: ({ drone, slot, seen }) => isId(drone) && isText(slot, 64) && /^\d{1,9}$/.test(`${seen}`),
    go: (api, { key, to, content }) =>
      api.PUT("/drones/{droneId}/slots/{slot}", {
        params: {
          path: { droneId: `${to.drone}`, slot: `${to.slot}` },
          header: { "Idempotency-Key": key, "If-Match": version(Number(to.seen)) },
        },
        body: content as NewContent,
      }),
  },
};
const wayOf = (kind: unknown) =>
  typeof kind === "string" && Object.hasOwn(ways, kind) ? ways[kind] : undefined;

/** What a browser may send, or nothing. */
export function read(sent: unknown): Sent | null {
  if (!isThing(sent)) return null;
  const { kind, key, organisation, person, to, content, fileIds } = sent;
  const right =
    isThing(to) &&
    isThing(content) &&
    isId(key) &&
    isId(organisation) &&
    isText(person, 200) &&
    Array.isArray(fileIds) &&
    fileIds.length <= 10 &&
    fileIds.every(isId) &&
    wayOf(kind)?.fits(to);
  return right ? (sent as Sent) : null;
}

/** 200: stored. 422: AERIS says no, and why. 401: nobody is signed in, or somebody else. 502: try again later. */
export const statusOf = (result: Result<unknown>) =>
  result.ok
    ? 200
    : result.code === "SIGN_IN_REQUIRED"
      ? 401
      : ["UNEXPECTED", "TOO_MANY_REQUESTS"].includes(result.code)
        ? 502
        : 422;

export async function send(request: Request): Promise<Response> {
  const sent = read(await request.json().catch(() => null));
  if (!sent) return answer({ ok: false, code: "BAD_REQUEST" } satisfies Result<never>, 422);
  const session = await currentSession().catch(() => null);
  // On a phone that two people use, nobody's test goes out under the name of the other one.
  if (session && stateOf(session).who !== sent.person)
    return answer({ ok: false, code: "SIGN_IN_REQUIRED" } satisfies Result<never>, 401);
  const result = await act<unknown>(sent.organisation, (api) => wayOf(sent.kind)!.go(api, sent));
  return answer(result, statusOf(result));
}
