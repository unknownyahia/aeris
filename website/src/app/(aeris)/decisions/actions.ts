"use server";
import type { Result } from "@/api/result";
import type { Decision, NewDecision, NewOpinion, NewOutcome, Opinion, Outcome } from "@/api/types";
import { act } from "@/server/here";

// The first word is always the organisation of the page that shows the form. The backend decides everything.
export async function decide(
  organisation: string,
  partId: string,
  key: string,
  decision: NewDecision,
): Promise<Result<Decision>> {
  return act(organisation, (api) =>
    api.POST("/parts/{partId}/decisions", {
      params: { path: { partId }, header: { "Idempotency-Key": key } },
      body: decision,
    }),
  );
}
export async function recordOutcome(
  organisation: string,
  decisionId: string,
  key: string,
  outcome: NewOutcome,
): Promise<Result<Outcome>> {
  return act(organisation, (api) =>
    api.POST("/decisions/{decisionId}/outcomes", {
      params: { path: { decisionId }, header: { "Idempotency-Key": key } },
      body: outcome,
    }),
  );
}
export async function writeOpinion(
  organisation: string,
  decisionId: string,
  key: string,
  opinion: NewOpinion,
): Promise<Result<Opinion>> {
  return act(organisation, (api) =>
    api.POST("/decisions/{decisionId}/opinions", {
      params: { path: { decisionId }, header: { "Idempotency-Key": key } },
      body: opinion,
    }),
  );
}
